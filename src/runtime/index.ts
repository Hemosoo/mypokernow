import { noteProblem } from '../support/problems';
import { PokerNowAdapter } from '../adapter/pokernow';
import { windowOver } from '../adapter/pokernow/covers';
import { CONTROLS_SELECTOR } from '../adapter/pokernow/selectors';
import { describeUnsupported, inspectLayout, type ObservedLayout } from '../adapter/pokernow/diagnostics';
import { AnimationCoordinator, warmArtwork, type AnimationHandle } from '../animation/core/coordinator';
import { carries } from '../animation/core/scroll';
import { Skin } from '../skin';
import { Stage } from '../stage/stage';
import { streetForEvent, type CompanionAction, type Settings, type Theme, type VisualCard, type VisualEvent } from '../types';
import type { Companion, CompanionModule } from '../puppy/types';
import { planForEvent } from '../puppy/plan';
import { isCompanionPreset, presetSpecies } from '../animation/presets/puppy';
import { getPreset } from '../animation/registry';
import { getCinema, setCinema } from '../animation/cinema';
import type { PreferenceStore } from '../salon/preferences';
import type { Salon, SalonDebug, SalonModule } from '../salon/types';
import type { TableState } from '../adapter/pokernow/table-state';

/** Marks a card the extension has finished deciding about; see `pnc-hold` in the skin. */
const RELEASED = 'data-pnc-released';
/** Longest a card waits to be taken in by the table reading (the stylesheet's own cap is longer). */
const HOLD_LIMIT = 2200;
/**
 * A card the reading has taken in still waits this long before it is shown, in case
 * its animation is decided a reading or two later (a deal arriving seat by seat).
 */
const GRACE = 260;
/** What a card shows: a released card that starts showing something else is held again. */
const showing = (card: Element): string => `${card.classList.contains('flipped') ? 'u' : 'd'}${card.classList.contains('not-visible') ? 'n' : 'v'}`
  + `${card.querySelector('.value')?.textContent ?? ''}${card.querySelector('.suit')?.textContent ?? ''}`;
const release = (card: HTMLElement): void => { if (card.isConnected && !card.hasAttribute(RELEASED)) card.setAttribute(RELEASED, showing(card)); };

/** How long the page may go without a table we know before PokerNow's own look comes back. */
const LOST_AFTER = 15_000;
/** So many faults within a minute, and this page is left alone. */
const MOST_FAULTS = 5;
/** The pointer has to travel this far, in pixels, to count as reaching for a button rather than resting on one. */
const REACH = 24;

export type RuntimeState = 'starting' | 'ready' | 'unsupported' | 'disabled' | 'error';

export interface RuntimeOptions {
  document: Document;
  /** Where the bundled fonts are served from; omit to fall back to system fonts. */
  fontBase?: string;
  /** The studio preview is not a /games/ address. */
  allowAnyLocation?: boolean;
  onStatus?(state: RuntimeState, reason: string, layout: ObservedLayout): void;
  /** Called when a card animation starts, so a host can offer pause, progress and replay. */
  onAnimation?(handle: AnimationHandle, event: VisualEvent): void;
  /**
   * Loads the table-companion module (the 3D puppy) on demand. Only themes with a
   * companion call it, so other skins never download or run the 3D renderer.
   */
  loadCompanion?(): Promise<CompanionModule>;
  /** Load the cinema (the Anime room's 3D shots) up front, so any effect can be tried at once: the studio's preview. */
  preloadCinema?: boolean;
  /** Loads the Salon, the first-person 3D room, and says where its files are. Only its own theme calls it. */
  loadSalon?(): Promise<SalonModule>;
  salonAssets?: string;
  /** Where the Salon keeps its own settings (sound, graphics). */
  salonPreferences?: PreferenceStore;
  /** Offers a way to report a problem from inside the room. */
  onReport?(): void;
  /** Offers PokerNow's own table from inside the room. */
  onOriginal?(): void;
  /**
   * The theme has been taken off by itself, because the page is not one it knows or because something
   * went wrong again and again; or, with nothing, it is back on because the table can be read again.
   */
  onStandAside?(why: 'unknown' | 'faults' | undefined): void;
  onSalon?(state: 'loading' | 'ready' | 'failed' | 'off', detail?: string): void;
}

/**
 * One table, fully dressed: the skin stylesheet, the animation engine and the
 * stage, driven by a single observer. The content script runs this against
 * PokerNow; the studio runs the very same code against its preview table.
 */
export class Runtime {
  private readonly host: HTMLDivElement;
  private readonly coordinator: AnimationCoordinator;
  private readonly skin: Skin;
  private readonly stage: Stage;
  private readonly adapter: PokerNowAdapter;
  private theme: Theme | undefined;
  private settings: Settings | undefined;
  private appearanceActive = false;
  private table: HTMLElement | undefined;
  /** Cards handed to an accepted animation; the animation conceals and then restores them. */
  private readonly awaiting = new Set<HTMLElement>();
  /** Cards in the latest accepted table reading, by element. */
  private accounted = new Map<HTMLElement, VisualCard>();
  private readonly heldSince = new WeakMap<HTMLElement, number>();
  private disposed = false;
  private readonly surface: HTMLElement;
  private companion: Companion | undefined;
  private companionModule: Promise<CompanionModule> | undefined;
  private companionRevision = 0;
  private readonly onGeometry = (event?: Event): void => { if (!carries(event, this.table)) return; this.stage.settle(); this.companion?.geometry(); };

  constructor(private readonly options: RuntimeOptions) {
    const document = options.document;
    this.host = document.createElement('div');
    this.host.setAttribute('data-pnc-overlay', 'runtime');
    this.host.setAttribute('aria-hidden', 'true');
    this.host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:visible;';
    const shadow = this.host.attachShadow({ mode: 'closed' });
    const surface = document.createElement('div');
    surface.setAttribute('data-pnc-overlay', 'surface');
    surface.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:visible;';
    shadow.append(surface);
    this.surface = surface;
    document.documentElement.append(this.host);
    this.skin = new Skin(document, { fontBase: options.fontBase });
    this.stage = new Stage(surface, this.skin, document);
    this.coordinator = new AnimationCoordinator(surface);
    this.adapter = new PokerNowAdapter({
      allowAnyLocation: options.allowAnyLocation,
      onInvalidate: () => this.coordinator.cancelAll(),
      onPresentation: (snapshot) => { this.appearanceActive = Boolean(snapshot && this.theme); this.table = snapshot?.table; },
      onScanEnd: () => this.attempt('Cards could not be shown.', () => this.releaseCards()),
      onTable: (state) => this.follow(state),
      onFault: () => this.fault(),
      onUnsupported: () => { if (!this.aside) this.report('unsupported', describeUnsupported(inspectLayout(document), this.appearanceActive)); },
      onSnapshot: (snapshot) => {
        if (this.aside) return;
        this.accounted = new Map([...snapshot.board, ...snapshot.holes].flatMap((card) => card.source ? [[card.source, card] as const] : []));
        this.report('ready', 'The skin is active and the table is being followed. Cards already on the felt are not replayed.',
          { profile: snapshot.profile, tableCount: 1, boardCount: 1, seatCount: snapshot.seats.length, cardCount: snapshot.board.length + snapshot.holes.length });
      },
      onEvent: (event) => this.animate(event),
    }, document);
    const view = document.defaultView ?? window;
    view.addEventListener('resize', this.onGeometry);
    view.addEventListener('scroll', this.onGeometry, { passive: true, capture: true });
    for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) view.addEventListener(type, this.onReach, { passive: true, capture: true });
  }

  /**
   * A theme never makes anybody wait. On your own turn, going for a button (or pressing a key) ends
   * whatever is still playing. The page's own controls are only watched here, never pressed.
   */
  private rested: { x: number; y: number } | undefined;
  private readonly onReach = (event: PointerEvent | KeyboardEvent): void => {
    const pointer = 'pointerType' in event ? event : undefined;
    if (!this.salonShowing && !this.coordinator.busy || !this.tableState?.seats.some((seat) => seat.you && seat.deciding)) { if (pointer) this.rested = { x: pointer.clientX, y: pointer.clientY }; return; }
    const target = event.target instanceof Element ? event.target : undefined;
    if (!pointer) { if ((event as KeyboardEvent).repeat || target?.matches('input,textarea,select,[contenteditable="true"]')) return; }
    else {
      if (!target?.closest(CONTROLS_SELECTOR)) return;
      this.rested ??= { x: pointer.clientX, y: pointer.clientY };
      if (event.type === 'pointermove' && Math.hypot(pointer.clientX - this.rested.x, pointer.clientY - this.rested.y) < REACH) return;
    }
    this.coordinator.hurryAll(); this.salon?.hurry();
  };

  /** Pass on the latest reading. Each part gets it on its own, so a fault in one never keeps it from the others. */
  private follow(state: TableState | undefined): void {
    this.tableState = state;
    this.recognise(Boolean(state && (state.open?.length || state.seats.some((seat) => seat.name || seat.stack !== undefined || seat.allIn))));
    if (this.aside) return;
    if (this.salon) try { this.salon.table(state); } catch (error) { noteProblem('The Salon could not follow the table.', error); this.loseSalon('The room lost track of the table.'); }
    if (!this.salonShowing) this.attempt('The table effects could not follow the table.', () => { this.veil(Boolean(state && this.table?.isConnected && windowOver(this.table))); this.stage.sync(state); });
    this.attempt('The companion could not follow the table.', () => this.companion?.table(state));
  }

  /**
   * PokerNow's own windows come first. Our effects are drawn above the whole page, so while one is open
   * over the table they are out of sight, and nothing is acted out that nobody could follow.
   */
  private veiled = false;
  private veil(over: boolean): void {
    if (over !== this.veiled) { this.veiled = over; this.host.style.opacity = over ? '0' : ''; if (over) this.coordinator.cancelAll(); }
    if (over) this.stage.settle();
  }

  /** Why the theme has stepped back and left PokerNow's own page showing, if it has. */
  private aside: 'unknown' | 'faults' | undefined;
  private lost: ReturnType<typeof setTimeout> | undefined;
  private faults: number[] = [];
  private attempt(where: string, act: () => void): void { try { act(); } catch (error) { noteProblem(where, error); this.fault(); } }
  /** Once is nothing. Again and again means that this page and this version do not go together. */
  private fault(): void {
    const now = Date.now(); this.faults = [...this.faults.filter((at) => now - at < 60_000), now];
    if (this.faults.length >= MOST_FAULTS && !this.aside) setTimeout(() => this.standAside('faults'), 0);
  }
  /** PokerNow may change its page any day. A theme that no longer knows the table must not dress it. */
  private recognise(known: boolean): void {
    if (known) {
      clearTimeout(this.lost); this.lost = undefined;
      if (this.aside === 'unknown') { this.aside = undefined; setTimeout(() => { if (!this.disposed && !this.aside && this.theme) { this.options.onStandAside?.(undefined); this.dress(this.theme, this.settings); } }, 0); }
    } else if (!this.lost && !this.aside && this.theme) {
      this.lost = setTimeout(() => { this.lost = undefined; if (this.options.document.hidden) this.recognise(false); else this.standAside('unknown'); }, LOST_AFTER);
    }
  }
  /** Give the page back exactly as PokerNow made it. The table is still looked for, unless it was us who failed. */
  private standAside(why: 'unknown' | 'faults'): void {
    if (this.disposed || this.aside || !this.theme) return;
    this.aside = why; clearTimeout(this.lost); this.lost = undefined;
    if (why === 'faults') this.adapter.stop();
    this.undress(); this.options.onStandAside?.(why);
  }

  get state(): { theme: Theme | undefined; settings: Settings | undefined } { return { theme: this.theme, settings: this.settings }; }

  /** Apply a theme and settings; pass no theme (or disabled settings) to restore the original page. */
  configure(theme: Theme | undefined, settings: Settings | undefined): void {
    if (this.disposed) return;
    this.aside = undefined; this.faults = []; clearTimeout(this.lost); this.lost = undefined;
    this.dress(theme, settings);
  }

  private dress(theme: Theme | undefined, settings: Settings | undefined): void {
    if (this.disposed || this.aside) return;
    this.coordinator.cancelAll();
    this.theme = theme && settings?.enabled ? theme : undefined;
    this.settings = settings;
    const root = this.options.document.documentElement;
    if (!this.theme || !settings) {
      this.adapter.stop();
      clearTimeout(this.lost); this.lost = undefined;
      this.undress();
      return;
    }
    this.syncSalon(this.theme, settings);
    this.skin.apply(this.theme, settings.reducedMotion);
    this.stage.configure(this.salonShowing ? undefined : this.theme, settings.effects, settings.reducedMotion);
    this.syncCompanion(this.theme, settings);
    this.syncCinema(this.theme);
    // Cards hold for a beat on entry only while an animation could take them over.
    if (settings.reducedMotion || this.salonShowing) { root.removeAttribute('data-pnc-cards'); this.watchCards(false); }
    else {
      // Cards that are on the table already are simply there; only what comes next is held.
      if (!root.hasAttribute('data-pnc-cards')) for (const card of this.options.document.querySelectorAll<HTMLElement>('.table .card-container')) release(card);
      root.setAttribute('data-pnc-cards', 'animated'); this.watchCards(true); warmArtwork(this.theme);
    }
    this.adapter.start();
    this.adapter.scan();
  }

  /** Take everything of ours off the page. */
  private undress(): void {
    this.coordinator.cancelAll();
    this.stage.configure(undefined, this.settings?.effects ?? { chips: false, celebrations: false, moments: false, ambience: false, winSize: 'balanced', othersWins: true }, true);
    this.skin.clear();
    this.options.document.documentElement.removeAttribute('data-pnc-cards');
    this.watchCards(false);
    for (const card of this.options.document.querySelectorAll(`[${RELEASED}]`)) card.removeAttribute(RELEASED);
    this.appearanceActive = false;
    this.releaseCompanion();
    this.releaseSalon();
  }

  scan(): void { if (this.theme) this.adapter.scan(); }

  /** The first-person room, while its theme is on. */
  private salon: Salon | undefined;
  private salonModule: Promise<SalonModule> | undefined;
  private salonRevision = 0;
  private salonShowing = false;
  /** Why the room cannot run here; once it has failed the flat table stays until the theme is chosen again. */
  private salonBlocked = false;
  private tableState: TableState | undefined;
  salonDebug(): SalonDebug | undefined { return this.salon?.debug(); }
  salonStep(dt: number, count?: number, show?: boolean): void { this.salon?.step(dt, count, show); }
  salonHands(): unknown { return this.salon?.hands() ?? []; }
  salonAim(yaw: number, pitch: number, lean?: number): void { this.salon?.aim(yaw, pitch, lean); }

  /**
   * Bring the room up behind the page. The flat table keeps running until the room has
   * drawn its first frame, and comes straight back if anything goes wrong with it.
   */
  private syncSalon(theme: Theme, settings: Settings): void {
    if (theme.scene !== 'salon') { this.salonBlocked = false; this.releaseSalon(); return; }
    if (this.salon) { this.salon.configure(theme, settings); return; }
    if (this.salonBlocked || !this.options.loadSalon || this.options.salonAssets === undefined) return;
    const revision = ++this.salonRevision, assets = this.options.salonAssets;
    const failed = (reason: string): void => { if (!this.disposed && revision === this.salonRevision) this.loseSalon(reason); };
    this.options.onSalon?.('loading');
    this.salonModule ??= this.options.loadSalon();
    this.salonModule.then((module) => {
      if (this.disposed || revision !== this.salonRevision || this.theme?.scene !== 'salon' || this.salon) return;
      const salon = module.createSalon({ document: this.options.document, assets, onFail: failed, ...(this.options.salonPreferences ? { preferences: this.options.salonPreferences } : {}), ...(this.options.onReport ? { onReport: this.options.onReport } : {}), ...(this.options.onOriginal ? { onOriginal: this.options.onOriginal } : {}),
        onRestart: () => { if (this.disposed || revision !== this.salonRevision) return; this.releaseSalon(); this.dress(this.theme, this.settings); }, onReady: () => {
        if (this.disposed || revision !== this.salonRevision) return;
        this.salonShowing = true; this.options.onSalon?.('ready'); this.dress(this.theme, this.settings);
      } });
      this.salon = salon; salon.configure(this.theme, this.settings ?? settings); salon.table(this.tableState);
    }, (error: unknown) => { this.salonModule = undefined; noteProblem('The Salon’s code could not load.', error); failed('The room could not be loaded.'); });
  }
  /** The room cannot go on: the flat table is back until the theme is chosen again. */
  private loseSalon(reason: string): void { this.salonBlocked = true; this.releaseSalon(); this.options.onSalon?.('failed', reason); this.dress(this.theme, this.settings); }
  private releaseSalon(): void {
    this.salonRevision++; const was = this.salon; this.salon = undefined; this.salonShowing = false;
    if (was) { was.dispose(); this.options.onSalon?.('off'); }
  }

  /** The studio's close-up on the companion: render it sharper while enlarged. */
  companionZoom(factor: number): void { this.companion?.zoom?.(factor); }
  /** Ask the table companion to act something out (studio preview only). */
  companionPerform(action: CompanionAction): boolean { return this.companion?.perform?.(action) ?? false; }
  /** The table companion's state, for tests and diagnostics; undefined when none is present. */
  companionDebug(): ReturnType<NonNullable<Companion['debug']>> | undefined { return this.companion?.debug?.(); }

  /** Create, update or remove the table companion to match the theme. */
  private syncCompanion(theme: Theme, settings: Settings): void {
    // The Puppy room keeps its puppy on the table. Any other room that uses a puppy card
    // animation gets a visitor, who appears for those animations only and then leaves.
    // The Cat Café works the same way with its cat.
    const wanted = Boolean(theme.companion) || Object.values(theme.animations).some((assignment) => isCompanionPreset(assignment.preset));
    if (!wanted || !this.options.loadCompanion) { this.releaseCompanion(); return; }
    if (this.companion) { this.companion.configure(theme, settings); this.stage.setDirector(theme.companion ? this.companion.director : undefined); return; }
    const revision = ++this.companionRevision;
    this.companionModule ??= this.options.loadCompanion();
    this.companionModule.then((module) => {
      // The theme may have changed (or the runtime gone) while the module loaded.
      if (this.disposed || revision !== this.companionRevision || !this.theme || this.companion) return;
      const companion = module.createCompanion(this.surface, this.options.document);
      if (!companion) return;
      this.companion = companion;
      companion.configure(this.theme, this.settings!);
      this.stage.setDirector(this.theme.companion ? companion.director : undefined);
      this.adapter.scan();
    }, (error: unknown) => { this.companionModule = undefined; noteProblem('The 3D companion could not load.', error); });
  }

  /**
   * The site may reuse a board card's element for the next street (an empty slot
   * that is filled and turned over) instead of inserting a new one. Mutation
   * callbacks run before the page is painted, so a released board card that starts
   * showing something new is held again in time, exactly like a new card.
   */
  private cardWatch: MutationObserver | undefined;
  private watchCards(on: boolean): void {
    if (!on) { this.cardWatch?.disconnect(); this.cardWatch = undefined; return; }
    if (this.cardWatch || typeof MutationObserver === 'undefined') return;
    this.cardWatch = new MutationObserver((records) => {
      const seen = new Set<Element>();
      for (const record of records) {
        const node = record.target.nodeType === 1 ? record.target as Element : record.target.parentElement;
        const card = node?.closest('.table-cards .card-container');
        if (!card || seen.has(card)) continue;
        seen.add(card);
        const was = card.getAttribute(RELEASED);
        if (was !== null && was !== showing(card) && !card.hasAttribute('data-pnc-concealed')) { card.removeAttribute(RELEASED); this.heldSince.delete(card as HTMLElement); }
      }
    });
    this.cardWatch.observe(this.options.document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }

  /**
   * Load the cinema when a theme uses a cinematic effect (or always, in the studio's
   * preview). It ships in the 3D module with the companions, so other themes never
   * download it. Until it arrives those effects play a regular effect instead.
   */
  private ownsCinema = false;
  private syncCinema(theme: Theme): void {
    const wanted = this.options.preloadCinema || Object.values(theme.animations).some((assignment) => getPreset(assignment.preset)?.cinema || (assignment.preset === 'random' && theme.table.motif === 'anime'));
    if (!wanted || getCinema() || !this.options.loadCompanion) return;
    this.companionModule ??= this.options.loadCompanion();
    this.companionModule.then((module) => {
      if (this.disposed || getCinema() || !module.createCinema) return;
      setCinema(module.createCinema());
      this.ownsCinema = true;
    }, (error: unknown) => { this.companionModule = undefined; noteProblem('The 3D companion could not load.', error); });
  }

  private releaseCompanion(): void {
    this.companionRevision++;
    this.stage.setDirector(undefined);
    this.companion?.dispose();
    this.companion = undefined;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const view = this.options.document.defaultView ?? window;
    view.removeEventListener('resize', this.onGeometry);
    view.removeEventListener('scroll', this.onGeometry, true);
    for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) view.removeEventListener(type, this.onReach, true);
    this.adapter.stop();
    clearTimeout(this.lost);
    this.releaseCompanion();
    this.releaseSalon();
    if (this.ownsCinema) { setCinema(undefined); this.ownsCinema = false; }
    this.coordinator.dispose();
    this.stage.dispose();
    this.skin.clear();
    this.options.document.documentElement.removeAttribute('data-pnc-cards');
    this.watchCards(false);
    for (const card of this.options.document.querySelectorAll(`[${RELEASED}]`)) card.removeAttribute(RELEASED);
    this.awaiting.clear();
    clearTimeout(this.recheckTimer);
    this.host.remove();
  }

  private report(state: RuntimeState, reason: string, layout: ObservedLayout = inspectLayout(this.options.document)): void {
    this.options.onStatus?.(state, reason, layout);
  }

  private animate(event: VisualEvent): void {
    // In the Salon the cards are real objects; nothing is animated over the page.
    if (!this.theme || !this.settings || this.salonShowing || this.aside || this.veiled) return;
    if (event.type === 'TABLE_READY' || event.type === 'HAND_VISUAL_RESET') { this.coordinator.cancelAll(); return; }
    const sources = event.cards.map((card) => card.source).filter((source): source is HTMLElement => Boolean(source));
    try {
      const street = streetForEvent(event.type);
      const species = street ? presetSpecies(this.theme.animations[street].preset) : undefined;
      const handle = this.coordinator.play(event, this.theme, { speed: this.settings.speed, reducedMotion: this.settings.reducedMotion,
        companionReady: Boolean(this.companion?.ready(species)), favorites: this.settings.favorites });
      this.options.onAnimation?.(handle, event);
      if (handle.progress < 1) this.companion?.animation(handle, event, planForEvent(event.id));
      // A declined event completes at once; its cards are released at the end of this scan.
      if (handle.progress < 1) {
        for (const source of sources) this.awaiting.add(source);
        const settle = (): void => { for (const source of sources) { this.awaiting.delete(source); release(source); } };
        void handle.finished.then(settle, () => { settle(); this.coordinator.cancelAll(); });
      }
    } catch (error) {
      noteProblem('An animation could not start.', error);
      this.coordinator.cancelAll(); this.fault();
      this.report('error', 'An animation could not start; the original cards remain available.');
    }
  }

  /**
   * New cards stay hidden (see `pnc-hold` in the skin) until the extension has
   * decided their fate: an animation takes them over, or they are shown now.
   * Board cards still being turned over by the site wait for the whole street,
   * so a flop never shows one card early. The stylesheet caps the wait at two and a half seconds,
   * so a card can never stay hidden if this code does not run.
   */
  private releaseCards(): void {
    const table = this.table;
    if (!table || !table.isConnected || this.aside) return;
    const boardCards = Array.from(table.querySelectorAll<HTMLElement>('.table-cards .card-container:not(.not-visible)'));
    const turning = boardCards.some((card) => !card.classList.contains('flipped'));
    const now = Date.now();
    for (const card of table.querySelectorAll<HTMLElement>(`.table-cards .card-container, .table-player-cards .card-container`)) {
      if (card.hasAttribute(RELEASED) || this.awaiting.has(card)) continue;
      // Nothing to see yet: an empty slot, or a hand the site keeps hidden.
      const unseen = card.classList.contains('not-visible') || Boolean(card.closest('.hide-cards'));
      if (!unseen) {
        // A card is shown only once the table reading has taken it in: while it is still
        // sliding in, turning over or being filled in, a reading can miss it, and showing it
        // then would give it away a moment before its animation starts.
        const known = this.accounted.get(card);
        const since = this.heldSince.get(card) ?? now;
        this.heldSince.set(card, since);
        const pending = (turning && boardCards.includes(card)) || !known || (card.classList.contains('flipped') && !known.identity) || now - since < GRACE;
        // Never hold for good: a card the reading cannot take in is shown after a short wait.
        if (pending && now - since < HOLD_LIMIT) { this.recheck(); continue; }
      }
      release(card);
    }
  }

  /** While a card is held, look again shortly even if the page goes quiet. */
  private recheckTimer: ReturnType<typeof setTimeout> | undefined;
  private recheck(): void {
    if (this.recheckTimer) return;
    this.recheckTimer = setTimeout(() => { this.recheckTimer = undefined; if (!this.disposed) this.adapter.scan(); }, 120);
  }
}
