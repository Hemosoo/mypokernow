import test from 'node:test';
import assert from 'node:assert/strict';
import { builtInThemes, createDefaultLibrary, createDefaultTheme, fallbackTheme } from '../src/themes/defaults';
import { migrateTheme, validateLibrary, validateTheme } from '../src/themes/schema';
import { exportTheme, importTheme } from '../src/themes/transfer';
import { validateImageDataUrl, validateRasterDimensions } from '../src/storage/assets';
import { cardSvg, cardDataUrl, cardSemanticRegions } from '../src/rendering/cards';
import type { Library, Rank, Street, Suit, Theme } from '../src/types';

/** Classic, wherever it stands in the list. */
const classicOf = <T extends object>(themes: T[]): T => themes.find((theme) => (theme as { id?: unknown }).id === 'room-monte-carlo')!;

test('defaults validate and orphaned selection recovers without deleting themes',()=>{
 const library=createDefaultLibrary();assert.deepEqual(validateLibrary(library),library);
 library.settings.activeThemeId='missing';assert.equal(validateLibrary(library).settings.activeThemeId,'room-monte-carlo','Classic takes over, never the 3D room');
 library.themes.push(library.themes[0]);assert.throws(()=>validateLibrary(library),/Duplicate/);
});
test('inert theme schema rejects code, remote URLs, nonfinite values, future versions',()=>{
 const theme=createDefaultTheme();
 for(const patch of [{version:99},{script:'alert(1)'},{animations:{...theme.animations,deal:{preset:'reveal.slam',parameters:{}}}},{animations:{...theme.animations,turn:{preset:'reveal.slam',parameters:{force:999}}}},{card:{...theme.card,backImage:'https://remote.test/a.png'}},{card:{...theme.card,shadow:Infinity}},{name:' '},{animations:{...theme.animations,flop:{preset:'flop.triple-spread',parameters:{bad:NaN}}}}]) assert.throws(()=>validateTheme({...theme,...patch}));
 assert.equal(validateTheme({...theme,name:'  Saved  '}).name,'Saved');
});
test('recognized version migration preserves appearance and rejects unknown fields',()=>{
 const theme=createDefaultTheme();const old={...theme,version:0,createdAt:undefined,updatedAt:undefined};
 assert.equal(validateTheme(old).version,2);assert.equal(validateTheme(old).table.feltColor,theme.table.feltColor);
 assert.deepEqual(migrateTheme(theme),theme);
});
test('portable JSON round-trip regenerates ID, preserves assignments and rejects malformed envelopes',async()=>{
 const theme=createDefaultTheme(),json=await exportTheme(theme), imported=await importTheme(json);
 assert.notEqual(imported.id,theme.id);assert.deepEqual(imported.animations,theme.animations);assert.deepEqual(imported.card,theme.card);
 await assert.rejects(importTheme('{"format":"unknown"}'));
 await assert.rejects(importTheme(JSON.stringify({...JSON.parse(json),script:'javascript'})));
 await assert.rejects(importTheme(JSON.stringify({...JSON.parse(json),assets:{'asset:unused':'data:image/png;base64,AA=='}})));
 await assert.rejects(importTheme('x'.repeat(6*1024*1024+1)),/exceeds/);
});
test('asset envelope rejects disguised executable data and invalid content signatures',()=>{
 for(const value of ['data:image/svg+xml;base64,PHN2Zz4=','https://example.com/x.png','data:image/png;base64,PHNjcmlwdD4=','data:image/jpeg;base64,aGVsbG8='])assert.throws(()=>validateImageDataUrl(value));
 validateImageDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZ0AAAAASUVORK5CYII=');
});
test('all 52 visible identities render self-contained correct SVG, backs never include ranks',()=>{
 const appearance=createDefaultTheme().card;
 for(const suit of ['hearts','diamonds','clubs','spades'] as Suit[])for(const rank of ['A','2','3','4','5','6','7','8','9','10','J','Q','K'] as Rank[]) {
  const svg=cardSvg({rank,suit},appearance);assert.ok(svg.includes('viewBox="0 0 90 110"'));assert.ok(svg.includes('data-part="rank"'));assert.ok(svg.includes('<path'));assert.ok(!svg.includes('<script'));assert.ok(cardDataUrl({rank,suit},appearance).startsWith('data:image/svg+xml;'));
  const regions=cardSemanticRegions({rank,suit});assert.ok(regions.some(r=>r.kind==='rank'));assert.ok(regions.some(r=>r.kind==='suit'));
  assert.ok(regions.every(r=>r.x>=0&&r.y>=0&&r.x+r.width<=1&&r.y+r.height<=1));
 }
 const back=cardSvg(undefined,appearance);assert.ok(!back.includes('<text'));assert.ok(back.includes('pattern'));
});
test('renderer refuses unsanitized color and uploaded URLs even if called outside schema',()=>{
 const a={...createDefaultTheme().card,back:'image' as const,backImage:'javascript:alert(1)',backColor:'red" onload="alert(1)'};
 const svg=cardSvg(undefined,a);assert.ok(!svg.includes('javascript:'));assert.ok(!svg.includes('onload'));
});

test('compressed raster headers are bounded before decode, preventing huge image allocation',()=>{
 const png=new Uint8Array(24);const pngData=new DataView(png.buffer);pngData.setUint32(16,100000);pngData.setUint32(20,100000);
 assert.throws(()=>validateRasterDimensions(png,'image/png'),/dimensions/);
 const jpeg=Uint8Array.from([255,216,255,192,0,17,8,255,255,255,255,1,1,0,0,0,0,0,0,0,0]);
 assert.throws(()=>validateRasterDimensions(jpeg,'image/jpeg'),/dimensions/);
 const webp=new Uint8Array(30);webp.set([86,80,56,88],12);webp[24]=255;webp[25]=255;webp[26]=255;
 assert.throws(()=>validateRasterDimensions(webp,'image/webp'),/dimensions/);
 pngData.setUint32(16,1024);pngData.setUint32(20,1024);validateRasterDimensions(png,'image/png');
});

test('random assignments round-trip on all streets and reject effect-specific tuning',async()=>{
 const theme=createDefaultTheme();
 const {resolvePreset}=await import('../src/animation/registry');
 for(const street of ['deal','flop','turn','river'] as const){
  theme.animations[street]={preset:'random',parameters:{}};
  for(const sample of [0,.25,.5,.999999])assert.ok(resolvePreset('random',street,()=>sample)!.supportedEvents.includes(street));
 }
 assert.deepEqual(validateTheme(theme).animations,theme.animations);
 assert.deepEqual((await importTheme(await exportTheme(theme))).animations,theme.animations);
 assert.throws(()=>validateTheme({...theme,animations:{...theme.animations,turn:{preset:'random',parameters:{force:1}}}}));
});

test('version 3 moves untuned house presets to the showpieces once and keeps deliberate choices', async () => {
 const { validateLibrary } = await import('../src/themes/schema');
 const { createDefaultLibrary } = await import('../src/themes/defaults');
 const { getPreset } = await import('../src/animation/registry');
 const v2 = structuredClone(createDefaultLibrary()) as unknown as { version: number; themes: { animations: Record<string, { preset: string; parameters: Record<string, number> }> }[] };
 v2.version = 2; (classicOf(v2.themes) as unknown as { updatedAt: string }).updatedAt = '2026-11-20T00:00:00.000Z';
 const pitchDefaults = Object.fromEntries(getPreset('deal.pitch')!.parameters.map((p) => [p.key, p.default]));
 classicOf(v2.themes).animations = { deal: { preset: 'deal.pitch', parameters: pitchDefaults }, flop: { preset: 'flop.cascade', parameters: {} },
   turn: { preset: 'reveal.turnover', parameters: { duration: 1200 } }, river: { preset: 'reveal.slam', parameters: {} } };
 const upgraded = validateLibrary(v2);
 assert.equal(upgraded.version, 15);
 assert.equal(classicOf(upgraded.themes).animations.deal.preset, 'deal.storm');
 assert.equal(classicOf(upgraded.themes).animations.flop.preset, 'random', 'the house flop, and since version 13 a surprise');
 assert.equal(classicOf(upgraded.themes).animations.turn.preset, 'reveal.turnover', 'tuned choices are kept');
 assert.equal(classicOf(upgraded.themes).animations.river.preset, 'reveal.slam', 'other presets are kept');
 // A house preset chosen after the upgrade stays chosen.
 const later = structuredClone(upgraded); classicOf(later.themes).animations.deal = { preset: 'deal.pitch', parameters: {} };
 assert.equal(classicOf(validateLibrary(later).themes).animations.deal.preset, 'deal.pitch');
});

test('library v5 adds Neon once (Sakura is now a Classic colourway), keeps every saved theme and choice, and reads older companions', () => {
 const v4 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: Record<string, unknown>; themes: Record<string, unknown>[] };
 v4.version = 4;
 delete v4.settings.recent;
 v4.themes = v4.themes.filter((theme) => theme.id !== 'room-neon' && theme.id !== 'room-sakura');
 const own: Record<string, unknown> = { ...structuredClone(classicOf(v4.themes)), id: 'mine-1', name: 'Friday club' };
 // A puppy saved before coats existed.
 own.companion = { kind: 'puppy', animations: true, intensity: 'playful', scale: 'large' };
 v4.themes.push(own);
 v4.settings.activeThemeId = 'mine-1';
 const upgraded = validateLibrary(v4);
 assert.equal(upgraded.version, 15);
 assert.deepEqual(upgraded.settings.recent, [], 'Older libraries gain an empty recent list');
 assert.equal(upgraded.settings.activeThemeId, 'mine-1', 'The owner keeps their theme');
 assert.equal(upgraded.themes.filter((theme) => theme.id === 'room-neon').length, 1);
 assert.equal(upgraded.themes.filter((theme) => theme.id === 'room-sakura').length, 0, 'Sakura arrives as a Classic colourway, not a room');
 const kept = upgraded.themes.find((theme) => theme.id === 'mine-1')!;
 assert.equal(kept.name, 'Friday club');
 assert.deepEqual(kept.companion, { kind: 'puppy', animations: true, intensity: 'playful', scale: 'large' }, 'Nothing is added to a saved companion');
 // Deleting a new room later is final: a v5 library is not re-migrated.
 const deleted = structuredClone(upgraded); deleted.themes = deleted.themes.filter((theme) => theme.id !== 'room-neon');
 assert.equal(validateLibrary(deleted).themes.some((theme) => theme.id === 'room-neon'), false);
 // The new decks, backs, felt patterns and emblems all validate and render.
 for (const id of ['room-neon']) {
  const theme = upgraded.themes.find((item) => item.id === id)!;
  assert.deepEqual(validateTheme(theme), theme);
  assert.ok(cardSvg({ rank: 'K', suit: 'hearts' }, theme.card).includes('data-part="rank"'));
  assert.ok(cardSvg(undefined, theme.card).includes('pattern'));
 }
 assert.throws(() => validateTheme({ ...createDefaultTheme(), companion: { kind: 'puppy', animations: true, intensity: 'normal', scale: 'medium', coat: 'tartan' } }));
});

test('library v6 adds Arcade, Rain District, Breach and Cat Café once, keeps every saved theme and choice, and adds the win settings', () => {
 const v5 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: { effects: Record<string, unknown>; activeThemeId: string }; themes: Record<string, unknown>[] };
 v5.version = 5;
 const added = ['room-arcade', 'room-rain', 'room-breach', 'room-cat'];
 v5.themes = v5.themes.filter((theme) => !added.includes(String(theme.id)));
 // Effects saved before the win settings existed, with the owner's own choices.
 v5.settings.effects = { chips: true, celebrations: false, moments: true, ambience: false };
 const own: Record<string, unknown> = { ...structuredClone(classicOf(v5.themes)), id: 'mine-2', name: 'Home game' };
 own.companion = { kind: 'puppy', animations: true, intensity: 'subtle', scale: 'small', coat: 'silver', collar: 'violet' };
 v5.themes.push(own);
 v5.settings.activeThemeId = 'mine-2';
 const upgraded = validateLibrary(v5);
 assert.equal(upgraded.version, 15);
 assert.equal(upgraded.settings.activeThemeId, 'mine-2', 'The owner keeps their theme');
 assert.deepEqual(upgraded.settings.effects, { chips: true, celebrations: false, moments: true, ambience: false, winSize: 'balanced', othersWins: true }, 'Earlier choices stay; the new settings take their defaults');
 for (const id of added) assert.equal(upgraded.themes.filter((theme) => theme.id === id).length, 1, `${id} added once`);
 assert.deepEqual(upgraded.themes.find((theme) => theme.id === 'mine-2')!.companion, own.companion, 'A saved companion is untouched');
 // Deleting a new room later is final.
 const deleted = structuredClone(upgraded); deleted.themes = deleted.themes.filter((theme) => theme.id !== 'room-rain');
 assert.equal(validateLibrary(deleted).themes.some((theme) => theme.id === 'room-rain'), false);
 // Each new room's deck, back, felt and emblem validate and draw.
 for (const id of added) {
  const theme = upgraded.themes.find((item) => item.id === id)!;
  assert.deepEqual(validateTheme(theme), theme);
  for (const rank of ['A', '10', 'K'] as Rank[]) assert.ok(cardSvg({ rank, suit: 'hearts' }, theme.card).includes('data-part="rank"'), `${id} ${rank}`);
  assert.ok(cardSvg(undefined, theme.card).includes('data-part="art"'));
 }
 // A library too full for the new rooms keeps every one of the owner's themes.
 const full = structuredClone(v5);
 full.themes = Array.from({ length: 100 }, (_, index) => ({ ...structuredClone(classicOf(v5.themes)), id: `owned-${index}`, name: `Owned ${index}` }));
 full.settings.activeThemeId = 'owned-0';
 const kept = validateLibrary(full);
 assert.equal(kept.themes.filter((theme) => String(theme.id).startsWith('owned-')).length, 100);
});

test('library v7 folds Obsidian, Rouge, Riviera and Sakura into Classic, keeping any the owner changed and the look in use', async () => {
 const { CLASSIC_COLOURWAYS, BUILT_IN_TIMESTAMP, builtInTheme, colourwayOf } = await import('../src/themes/defaults');
 const shipped = (id: string, name: string, colourway: string) => ({ ...structuredClone(builtInTheme('room-monte-carlo')!), ...structuredClone(CLASSIC_COLOURWAYS.find((c) => c.id === colourway)!.look), id, name });
 const v6 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: Record<string, unknown>; themes: Record<string, unknown>[] };
 v6.version = 6;
 delete v6.settings.mode;
 // The four rooms as they shipped in version 6, one of them edited by its owner.
 const rouge = shipped('room-rouge', 'Rouge', 'claret'), obsidian = shipped('room-obsidian', 'Obsidian', 'obsidian'), riviera = shipped('room-riviera', 'Riviera', 'midnight');
 const sakura = { ...shipped('room-sakura', 'Sakura', 'sakura'), updatedAt: '2026-11-15T10:00:00.000Z' };
 (sakura.table as unknown as Record<string, unknown>).inscription = 'Hanami';
 const monteCarlo = { ...classicOf(v6.themes), name: 'Monte Carlo' };
 const catCafe = v6.themes.find((theme) => theme.id === 'room-cat')!;
 catCafe.companion = { ...(catCafe.companion as object), catCoat: 'tabby', eyes: 'green' };
 v6.themes = [monteCarlo, obsidian, rouge, riviera, sakura, ...v6.themes.filter((theme) => theme.id !== 'room-monte-carlo' && theme.id !== 'room-salon')];
 v6.settings.activeThemeId = 'room-rouge';
 v6.settings.recent = ['room-rouge', 'room-obsidian', 'room-neon'];
 const upgraded = validateLibrary(v6);
 assert.equal(upgraded.version, 15);
 const ids = upgraded.themes.map((theme) => theme.id);
 for (const gone of ['room-obsidian', 'room-rouge', 'room-riviera']) assert.ok(!ids.includes(gone), `${gone} folds into Classic`);
 // Version 7 kept a copy its owner changed; version 10 finishes the job and removes it too.
 assert.ok(!ids.includes('room-sakura'), 'A changed copy of a retired room goes in version 10');
 // Rouge was in use: Classic takes over, wearing Claret, so the table looks the same.
 assert.equal(upgraded.settings.activeThemeId, 'room-monte-carlo');
 const classic = upgraded.themes.find((theme) => theme.id === 'room-monte-carlo')!;
 assert.equal(classic.name, 'Classic');
 assert.equal(colourwayOf(classic)?.id, 'claret');
 assert.equal(classic.updatedAt, BUILT_IN_TIMESTAMP, 'Wearing a colourway still counts as untouched');
 assert.deepEqual(upgraded.settings.recent, ['room-neon'], 'Recent drops the rooms that went');
 assert.equal(upgraded.settings.mode, undefined, 'The owner is asked how to start');
 // An untouched Cat Café gets the new grey tabby.
 assert.equal(upgraded.themes.find((theme) => theme.id === 'room-cat')!.companion!.catCoat, 'grey');

 // A Classic the owner edited is never overwritten: the room in use stays instead.
 const edited = structuredClone(v6);
 edited.themes[edited.themes.indexOf(classicOf(edited.themes))] = { ...classicOf(edited.themes), updatedAt: '2026-11-16T09:00:00.000Z', table: { ...(classicOf(edited.themes).table as object), inscription: 'Friday' } };
 const kept = validateLibrary(edited);
 // Version 10 retires Rouge even so; Classic takes over and keeps its owner's edits.
 assert.equal(kept.settings.activeThemeId, 'room-monte-carlo');
 assert.ok(!kept.themes.some((theme) => theme.id === 'room-rouge'));
 assert.equal(kept.themes.find((theme) => theme.id === 'room-monte-carlo')!.table.inscription, 'Friday');
 assert.ok(!kept.themes.some((theme) => theme.id === 'room-obsidian'), 'Rooms not in use still fold');
 // An edited Cat Café keeps its owner's cat.
 const ownCat = structuredClone(v6); const cafe = ownCat.themes.find((theme) => theme.id === 'room-cat')!; cafe.updatedAt = '2026-11-17T09:00:00.000Z';
 assert.equal(validateLibrary(ownCat).themes.find((theme) => theme.id === 'room-cat')!.companion!.catCoat, 'tabby');
});

test('a theme written by an AI imports from its whole answer, and refusals say what is wrong', async () => {
 const { completeTheme, explain, importThemeText, aiPrompt } = await import('../src/themes/ai');
 const prompt = aiPrompt();
 for (const word of ['"face"', '#rrggbb', 'flop.grand', 'reveal.crystallization', '- motif "arcade": face "pixel"; back "pixel"; emblem "coin" or "none". It has animations of its own']) assert.ok(prompt.includes(word), `The prompt lists ${word}`);
 assert.ok(!/deal\.puppy|flop\.cat|reveal\.decrypt|deal\.packet|flop\.skyfall|"puppy"|"cat"/.test(prompt), 'Effects that belong to one theme are not offered to an AI, nor are the animals');
 const answer = `Here's a theme for you!\n\`\`\`json\n${JSON.stringify({
  name: 'Deep Sea', description: 'Glowing jellyfish over a dark ocean', extra: 'ignored',
  card: { face: 'neon', back: 'circuit', backColor: '#0a2a3a', faceColor: '#06141c', redColor: '#f6b', blackColor: '7ff3ff', borderColor: '#1d4a5a', borderRadius: 8, shadow: 0.5, sparkle: true },
  table: { feltColor: '#0b3550', railColor: '#04121a', backgroundColor: '#020a10', trimColor: '#5cf2ff', inscription: 'Deep Sea', emblem: 'none', motif: 'neon' },
  animations: { deal: { preset: 'deal.storm' }, flop: 'flop.hologram', turn: { preset: 'reveal.decrypt' }, river: { preset: 'reveal.does-not-exist' } },
 })}\n\`\`\`\nEnjoy the depths.`;
 const theme = await importThemeText(answer);
 assert.equal(theme.name, 'Deep Sea');
 assert.equal(theme.card.redColor, '#ff66bb', 'Short colours are expanded');
 assert.equal(theme.card.blackColor, '#7ff3ff', 'A missing # is forgiven');
 assert.equal(theme.board.color, '#0b3550', 'A missing board takes the felt');
 assert.deepEqual(Object.values(theme.animations).map((a) => a.preset), ['deal.storm', 'random', 'random', 'random'], 'An unknown effect, or another theme’s, falls back to the house one');
 // The motif decides: what does not go with it becomes what does, and its own moves come with it.
 const mixed = completeTheme({ ...JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)), table: { ...theme.table, motif: 'breach', emblem: 'crown' } });
 assert.deepEqual([mixed.card.face, mixed.card.back, mixed.table.emblem, mixed.card.faceColor], ['cipher', 'glyph', 'chip', '#06141c']); assert.deepEqual(Object.values(mixed.animations).map((a) => a.preset), ['deal.packet', 'flop.decrypt', 'reveal.decrypt', 'reveal.decrypt']);
 assert.match(theme.id, /^theme-/);
 // Strict where it matters: a face that does not exist is refused, and the reason names the field.
 let message = '';
 try { completeTheme({ ...JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)), card: { face: 'glitter', back: 'solid', backColor: '#000000', faceColor: '#ffffff', redColor: '#ff0000', blackColor: '#000000', borderColor: '#cccccc' } }); }
 catch (error) { message = explain(error); }
 assert.match(message, /card\.face/);
 await assert.rejects(importThemeText('no theme here'));
 assert.match(explain(new SyntaxError('x')), /first \{ to the last \}/);
});

test('every built-in theme, and Classic in each colourway, has a recording, a thumbnail still and a length for its hover preview', async () => {
 const { existsSync, readFileSync } = await import('node:fs');
 const { CLASSIC_COLOURWAYS, withColourway } = await import('../src/themes/defaults');
 const { themeClip, themePoster } = await import('../src/studio/ThemeThumb');
 const lengths = JSON.parse(readFileSync('public/media/themes.json', 'utf8')) as Record<string, number>;
 const looks = builtInThemes.flatMap((theme) => theme.id === 'room-monte-carlo' ? CLASSIC_COLOURWAYS.map((colourway) => withColourway(theme, colourway)) : [theme]);
 for (const theme of looks) {
  const clip = themeClip(theme);
  assert.ok(clip, `${theme.name} has a clip`);
  assert.ok(existsSync(`public/${clip!.replace('./', '')}`), `${clip} was recorded`);
  const poster = themePoster(theme)!;
  assert.ok(existsSync(`public/${poster.replace('./', '')}`), `${poster} exists`);
  const key = clip!.slice('./media/theme-'.length, -'.webm'.length);
  assert.ok(lengths[key]! > 2, `${key} has a length`);
 }
 assert.equal(themeClip(withColourway(classicOf(builtInThemes), CLASSIC_COLOURWAYS[2]!)), './media/theme-room-monte-carlo.claret.webm');
 // A theme someone changed, or made, has no recording: it would show the wrong look.
 const neon = builtInThemes.find((theme) => theme.id === 'room-neon')!, edited = { ...structuredClone(neon), table: { ...neon.table, feltColor: '#123456' } };
 assert.equal(themeClip(edited), undefined);
 assert.equal(themePoster(edited), undefined, 'and keeps its drawn preview');
 assert.equal(themeClip({ ...structuredClone(neon), id: 'theme-mine' }), undefined);
 // A room you sit in brings its own cards and table, so its recording is right for any copy of it.
 const salon = builtInThemes.find((theme) => theme.id === 'room-salon')!;
 assert.equal(themeClip({ ...structuredClone(salon), id: 'theme-mine', card: { ...salon.card, face: 'neon' } }), './media/theme-room-salon.webm');
});

test('library v8 adds the Anime room once and keeps the theme in use', () => {
 const v7 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: { activeThemeId: string }; themes: Record<string, unknown>[] };
 v7.version = 7;
 v7.themes = v7.themes.filter((theme) => theme.id !== 'room-anime');
 const own: Record<string, unknown> = { ...structuredClone(classicOf(v7.themes)), id: 'mine-3', name: 'Friday game' };
 v7.themes.push(own);
 v7.settings.activeThemeId = 'mine-3';
 const upgraded = validateLibrary(v7);
 assert.equal(upgraded.version, 15);
 assert.equal(upgraded.settings.activeThemeId, 'mine-3', 'The owner keeps their theme');
 assert.equal(upgraded.themes.filter((theme) => theme.id === 'room-anime').length, 1, 'Anime is added once');
 assert.deepEqual(upgraded.themes.map((theme) => theme.id), [...builtInThemes.map((theme) => theme.id), 'mine-3'], 'in its place in the house order, with the owner\'s own themes after');
 const anime = upgraded.themes.find((theme) => theme.id === 'room-anime')!;
 assert.deepEqual([anime.animations.deal.preset, anime.animations.flop.preset, anime.animations.turn.preset, anime.animations.river.preset], ['deal.afterimage', 'flop.skyfall', 'reveal.thunder', 'reveal.final-strike']);
 assert.equal(anime.table.motif, 'anime'); assert.equal(anime.card.face, 'cel'); assert.equal(anime.card.back, 'sunset');
 // A library that already has it is not changed again.
 assert.equal(validateLibrary(structuredClone(upgraded)).themes.filter((theme) => theme.id === 'room-anime').length, 1);
});

test('library v9 moves an untouched Anime room onto the Cel Hero deck and leaves an edited one alone', () => {
 const v8 = structuredClone(createDefaultLibrary()) as unknown as { version: number; themes: Record<string, any>[] };
 v8.version = 8;
 const shipped = v8.themes.find((theme) => theme.id === 'room-anime')!;
 shipped.card = { ...shipped.card, face: 'modern', back: 'burst', redColor: '#e3244e', blackColor: '#1c1838', borderColor: '#d9d2ef', borderRadius: 8 };
 const edited = { ...structuredClone(shipped), id: 'room-anime-mine', updatedAt: new Date().toISOString() };
 v8.themes.push(edited);
 const upgraded = validateLibrary(v8);
 assert.equal(upgraded.version, 15);
 const anime = upgraded.themes.find((theme) => theme.id === 'room-anime')!;
 assert.equal(anime.card.face, 'cel'); assert.equal(anime.card.back, 'sunset'); assert.equal(anime.card.borderColor, '#1a1033');
 assert.equal(anime.table.motif, 'anime', 'only the cards change');
 const mine = upgraded.themes.find((theme) => theme.id === 'room-anime-mine')!;
 assert.equal(mine.card.face, 'modern'); assert.equal(mine.card.back, 'burst');
 // An Anime room its owner saved kept their deck, until version 14 gave every room its own back; the back they had is one of Anime's.
 const saved = structuredClone(v8); saved.themes.find((theme) => theme.id === 'room-anime')!.updatedAt = new Date().toISOString();
 const { face, back } = validateLibrary(saved).themes.find((theme) => theme.id === 'room-anime')!.card; assert.deepEqual([face, back], ['cel', 'burst']);
});

test('the Cel Hero deck draws every card with its outlined index, cel suit and sunset back', () => {
 const anime = builtInThemes.find((theme) => theme.id === 'room-anime')!;
 for (const suit of ['hearts', 'diamonds', 'clubs', 'spades'] as Suit[]) for (const rank of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as Rank[]) {
  const svg = cardSvg({ rank, suit }, anime.card, { accent: anime.table.trimColor });
  assert.ok(svg.includes('data-part="rank"') && svg.includes('data-id="index-suit"') && svg.includes('clip-path="url(#shade)"'), `${rank} of ${suit}`);
  assert.ok(!svg.includes('NaN') && !svg.includes('undefined'), `${rank} of ${suit} has only real numbers`);
  assert.equal(svg.includes('data-id="crown"'), rank === 'J' || rank === 'Q' || rank === 'K');
 }
 const back = cardSvg(undefined, anime.card, { accent: anime.table.trimColor });
 assert.ok(back.includes('url(#sky)') && back.includes('data-id="medallion"') && !back.includes('NaN'));
 // Four-colour decks still colour diamonds blue and clubs green.
 assert.ok(cardSvg({ rank: 'Q', suit: 'diamonds' }, anime.card, { fourColor: true }).includes('#1f55c4'));
});

test('library v10 removes every leftover retired room, keeps the owner\'s own themes, and adds Chrome once', () => {
 const v9 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: Record<string, any>; themes: Record<string, any>[] };
 v9.version = 9;
 v9.themes = v9.themes.filter((theme) => theme.id !== 'room-chrome');
 const classic = v9.themes.find((theme) => theme.id === 'room-monte-carlo')!;
 const leftover = (id: string, name: string) => ({ ...structuredClone(classic), id, name, updatedAt: '2026-12-01T10:00:00.000Z' });
 const mine = { ...structuredClone(classic), id: 'theme-mine-1', name: 'Rouge copy' };
 v9.themes.push(leftover('room-rouge', 'Rouge'), leftover('room-sakura', 'Sakura'), leftover('room-obsidian', 'Obsidian'), mine);
 v9.settings.activeThemeId = 'room-sakura';
 v9.settings.recent = ['room-sakura', 'room-neon', 'theme-mine-1'];
 v9.settings.favorites = ['room-rouge', 'room-cat'];
 const upgraded = validateLibrary(v9);
 assert.equal(upgraded.version, 15);
 const ids = upgraded.themes.map((theme) => theme.id);
 for (const gone of ['room-rouge', 'room-sakura', 'room-obsidian', 'room-riviera']) assert.ok(!ids.includes(gone), `${gone} is gone`);
 assert.ok(ids.includes('theme-mine-1'), 'A theme the owner made stays, whatever its name');
 assert.equal(upgraded.settings.activeThemeId, 'room-monte-carlo', 'Classic takes over from the retired room in use');
 assert.deepEqual(upgraded.settings.recent, ['room-neon', 'theme-mine-1']);
 assert.deepEqual(upgraded.settings.favorites, ['room-cat']);
 assert.equal(upgraded.themes.filter((theme) => theme.id === 'room-chrome').length, 1, 'Chrome is added once');
 const chrome = upgraded.themes.find((theme) => theme.id === 'room-chrome')!;
 assert.deepEqual([chrome.card.face, chrome.card.back, chrome.table.motif], ['couture', 'chrome', 'chrome']);
 assert.equal(validateLibrary(structuredClone(upgraded)).themes.filter((theme) => theme.id === 'room-chrome').length, 1);
});

test('library v11 adds The Salon once, v12 lifts it to the top; both leave the theme in use alone and respect a later deletion', () => {
 const v10 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: Record<string, any>; themes: Record<string, any>[] };
 v10.version = 10;
 v10.themes = v10.themes.filter((theme) => theme.id !== 'room-salon');
 const before = v10.themes.map((theme) => theme.id);
 v10.settings.activeThemeId = 'room-chrome';
 const upgraded = validateLibrary(v10);
 assert.equal(upgraded.version, 15);
 assert.deepEqual(upgraded.themes.map((theme) => theme.id), ['room-salon', ...before]);
 assert.equal(upgraded.settings.activeThemeId, 'room-chrome');
 assert.equal(upgraded.themes[0]!.scene, 'salon');
 assert.ok(upgraded.themes.slice(1).every((theme) => theme.scene === undefined), 'every other theme is still the flat table');
 const without = structuredClone(upgraded); without.themes = without.themes.filter((theme) => theme.id !== 'room-salon');
 assert.ok(!validateLibrary(without).themes.some((theme) => theme.id === 'room-salon'), 'deleted is deleted');
});

test('library v12 moves an existing Salon to the top and keeps everything else about the library', () => {
 const v11 = structuredClone(createDefaultLibrary()) as unknown as { version: number; settings: Record<string, any>; themes: Record<string, any>[] };
 v11.version = 11;
 const salon = v11.themes.shift()!; salon.description += ' In preview.'; salon.updatedAt = '2026-12-01T00:00:00.000Z';
 const own = { ...structuredClone(v11.themes[0]!), id: 'mine-12', name: 'Mine' };
 v11.themes.push(salon, own); v11.settings.activeThemeId = 'mine-12'; v11.settings.speed = 2;
 const upgraded = validateLibrary(v11);
 assert.deepEqual(upgraded.themes.map((theme) => theme.id), ['room-salon', ...builtInThemes.slice(1).map((theme) => theme.id), 'mine-12']);
 assert.ok(!upgraded.themes[0]!.description!.includes('preview')); assert.equal(upgraded.themes[0]!.updatedAt, salon.updatedAt);
 assert.deepEqual([upgraded.settings.activeThemeId, upgraded.settings.speed], ['mine-12', 2]);
 const renamed = structuredClone(upgraded) as any; renamed.version = 11; renamed.themes[0].description = 'My words. In preview'; renamed.settings.activeThemeId = 'room-salon';
 const again = validateLibrary(renamed); assert.equal(again.themes[0]!.description, 'My words. In preview'); assert.equal(again.settings.activeThemeId, 'room-salon', 'whoever uses it keeps using it');
});

test('a new library leads with The Salon but starts on Classic, and nothing falls back to 3D while a flat theme is left', () => {
 const library = createDefaultLibrary(), salon = library.themes[0]!, neon = library.themes.find((theme) => theme.id === 'room-neon')!;
 assert.equal(salon.id, 'room-salon'); assert.equal(library.settings.activeThemeId, 'room-monte-carlo');
 assert.equal(fallbackTheme(library.themes)!.id, 'room-monte-carlo'); assert.equal(fallbackTheme([salon, neon])!.id, 'room-neon'); assert.equal(fallbackTheme([salon])!.id, 'room-salon'); assert.equal(fallbackTheme([]), undefined);
});

test('the Couture deck draws every card in its suit colour, with a pale index and the gold numeral', async () => {
 const { buildSkinCss } = await import('../src/skin/css');
 const chrome = builtInThemes.find((theme) => theme.id === 'room-chrome')!;
 const frameOf = (svg: string) => /id="frame"[^>]*><stop offset="0" stop-color="[^"]+"\/><stop offset=".3" stop-color="([^"]+)"/.exec(svg)![1];
 for (const suit of ['hearts', 'diamonds', 'clubs', 'spades'] as Suit[]) for (const rank of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as Rank[]) {
  const svg = cardSvg({ rank, suit }, chrome.card, { accent: chrome.table.trimColor });
  assert.ok(svg.includes('data-part="rank"') && svg.includes('data-id="index-suit"') && svg.includes('url(#gold)'), `${rank} of ${suit}`);
  assert.ok(!svg.includes('NaN') && !svg.includes('undefined'), `${rank} of ${suit} has only real numbers`);
  assert.equal(svg.includes('data-id="crown"'), rank === 'J' || rank === 'Q' || rank === 'K');
 }
 // Red suits wear red chrome and black suits black chrome; four-colour gives diamonds and clubs their own.
 const frame = (rank: Rank, suit: Suit, fourColor = false) => frameOf(cardSvg({ rank, suit }, chrome.card, { fourColor }));
 assert.equal(frame('7', 'hearts'), frame('K', 'diamonds'));
 assert.equal(frame('7', 'spades'), frame('K', 'clubs'));
 assert.notEqual(frame('7', 'hearts'), frame('7', 'spades'));
 assert.notEqual(frame('7', 'diamonds', true), frame('7', 'hearts', true));
 assert.notEqual(frame('7', 'clubs', true), frame('7', 'spades', true));
 const back = cardSvg(undefined, chrome.card, { accent: chrome.table.trimColor });
 assert.ok(back.includes('data-id="medallion"') && !back.includes('NaN') && !back.includes('data-part="rank"'));
 // The idle light only comes with the Chrome table, and reduced motion switches it off.
 const css = buildSkinCss(chrome);
 assert.ok(css.includes('.table:not(.red)::before') && css.includes('pnc-sway') && css.includes('pointer-events:none'));
 assert.ok(css.includes('[data-pnc-motion="reduced"] .table::before{display:none}'));
 assert.ok(!buildSkinCss(classicOf(builtInThemes)).includes('pnc-sway'), 'Other rooms have no idle layer');
});

test('every list follows the house order, the most elaborate rooms first, with the owner\'s own themes after in the order they were made', () => {
 const order = ['room-salon', 'room-anime', 'room-puppy', 'room-cat', 'room-chrome', 'room-rain', 'room-breach', 'room-neon', 'room-arcade', 'room-monte-carlo'];
 assert.deepEqual(builtInThemes.map((theme) => theme.id), order);
 const library = createDefaultLibrary(), own = (id: string) => ({ ...structuredClone(library.themes[0]!), id, name: id });
 library.themes = [own('mine-b'), ...library.themes.reverse(), own('mine-a')]; library.settings.activeThemeId = 'mine-a';
 const saved = validateLibrary(library);
 assert.deepEqual(saved.themes.map((theme) => theme.id), [...order, 'mine-b', 'mine-a']); assert.equal(saved.settings.activeThemeId, 'mine-a');
 const fewer = structuredClone(saved); fewer.themes = fewer.themes.filter((theme) => theme.id !== 'room-chrome');
 assert.ok(!validateLibrary(fewer).themes.some((theme) => theme.id === 'room-chrome'), 'ordering brings nothing back');
});

test('a built-in saved by an older version and never changed becomes today\'s, so it has its preview; anything its owner changed is left alone', async () => {
 const { themeClip } = await import('../src/studio/ThemeThumb');
 const library = createDefaultLibrary(), named = (id: string) => library.themes.find((theme) => theme.id === id)!;
 // As shipped once: a puppy with no coat or collar, a green-eyed tabby, a Salon that had picked up another deal, Classic in Midnight.
 delete (named('room-puppy').companion as any).coat; delete (named('room-puppy').companion as any).collar;
 Object.assign(named('room-cat').companion!, { catCoat: 'tabby', eyes: 'green' }); named('room-salon').animations.deal = { preset: 'deal.storm', parameters: {} };
 const { CLASSIC_COLOURWAYS } = await import('../src/themes/defaults'), midnight = CLASSIC_COLOURWAYS.find((item) => item.id === 'midnight')!; Object.assign(named('room-monte-carlo'), structuredClone(midnight.look));
 const felt = named('room-neon'); felt.table.feltColor = '#123456'; felt.updatedAt = '2026-12-02T10:00:00.000Z';
 const loaded = validateLibrary(library), after = (id: string) => loaded.themes.find((theme) => theme.id === id)!;
 for (const id of ['room-puppy', 'room-cat', 'room-salon']) { assert.deepEqual(after(id), builtInThemes.find((theme) => theme.id === id), id); assert.ok(themeClip(after(id))); }
 assert.equal(after('room-monte-carlo').table.feltColor, midnight.look.table.feltColor, 'Classic keeps its colourway'); assert.equal(themeClip(after('room-monte-carlo')), './media/theme-room-monte-carlo.midnight.webm');
 assert.equal(after('room-neon').table.feltColor, '#123456', 'an edited theme keeps its edits');
});

test('Classic, Neon and Chrome share their effects, and every other theme plays only its own', async () => {
  const { presets, resolvePreset } = await import('../src/animation/registry');
  const { belongs, familyOf, looksOf, movesOf } = await import('../src/themes/family');
  const library = createDefaultLibrary(), drawn = (theme: Theme, street: Street, hearts: string[] = []): string[] => [...new Set(Array.from({ length: 200 }, (_, index) => resolvePreset('random', street, () => index / 200, hearts, theme)!.id))].sort();
  const reveals = ['reveal.crystallization', 'reveal.fragment-assembly', 'reveal.showdown', 'reveal.slam', 'reveal.spotlight', 'reveal.squeeze', 'reveal.turnover'];
  const house = { deal: ['deal.dealer-flick', 'deal.orbit', 'deal.pitch', 'deal.storm'], flop: ['flop.cascade', 'flop.crystal-spread', 'flop.grand', 'flop.triple-orbit', 'flop.triple-spread'], turn: reveals, river: reveals };
  const animal = (kind: string) => ({ deal: [`deal.${kind}`], flop: [`flop.${kind}`], turn: [`turn.${kind}`], river: [`river.${kind}`] }), strikes = ['reveal.final-strike', 'reveal.thunder'];
  const plays: Record<string, Record<Street, string[]>> = { 'room-monte-carlo': house, 'room-neon': house, 'room-chrome': house, 'room-puppy': animal('puppy'), 'room-cat': animal('cat'),
    'room-arcade': { deal: ['deal.pixel'], flop: ['flop.pixel'], turn: ['reveal.pixel'], river: ['reveal.pixel'] }, 'room-rain': { deal: ['deal.hologram'], flop: ['flop.hologram'], turn: ['reveal.hologram'], river: ['reveal.hologram'] },
    'room-breach': { deal: ['deal.packet'], flop: ['flop.decrypt'], turn: ['reveal.decrypt'], river: ['reveal.decrypt'] }, 'room-anime': { deal: ['deal.afterimage'], flop: ['flop.skyfall'], turn: strikes, river: strikes } };
  const streets = ['deal', 'flop', 'turn', 'river'] as const, flat = library.themes.filter((theme) => !theme.scene); assert.equal(flat.length, Object.keys(plays).length);
  for (const theme of flat) for (const street of streets) {
    assert.deepEqual(drawn(theme, street), plays[theme.id]![street], `${theme.name} ${street}`);
    const assigned = theme.animations[street].preset; assert.ok(assigned === 'random' ? familyOf(theme) === 'house' : belongs(assigned, familyOf(theme), street), `${theme.name} ships with its own ${street}`);
  }
  // Every effect has one home.
  for (const preset of presets) assert.equal(new Set(flat.filter((theme) => preset.supportedEvents.some((street) => plays[theme.id]![street].includes(preset.id))).map(familyOf)).size, 1, preset.id);
  // Every theme wears what belongs to it, and the usual move is the first of its choices.
  for (const theme of flat) { const looks = looksOf(familyOf(theme)); assert.ok(looks.faces.includes(theme.card.face) && looks.backs.includes(theme.card.back) && looks.motifs.includes(theme.table.motif) && looks.emblems.includes(theme.table.emblem), theme.name); if (familyOf(theme) !== 'house') for (const street of streets) assert.equal(movesOf(familyOf(theme), street)![0], theme.animations[street].preset, `${theme.name} ${street}`); }
  // The Salon plays none of them.
  const salon = library.themes.find((theme) => theme.scene)!; assert.equal(familyOf(salon), 'salon'); assert.ok(!presets.some((preset) => belongs(preset.id, 'salon'))); assert.equal(resolvePreset('random', 'flop', () => 0, [], salon), undefined);
  // Hearts narrow the choice, but never past what belongs.
  const classic = library.themes.find((theme) => theme.id === 'room-monte-carlo')!;
  assert.deepEqual(drawn(classic, 'flop', ['flop.cascade', 'flop.puppy', 'flop.pixel']), ['flop.cascade']); assert.deepEqual(drawn(classic, 'flop', ['flop.puppy']), house.flop);
});

test('version 15: Rain District is dealt by its own projector, and nothing else changes', async () => {
  const { isOriginal } = await import('../src/themes/defaults');
  const old = structuredClone(createDefaultLibrary()) as unknown as Library; (old as { version: number }).version = 14;
  const flick = (tuned = {}): Theme['animations']['deal'] => ({ preset: 'deal.dealer-flick', parameters: tuned }), of = (library: Library, id: string): Theme => library.themes.find((theme) => theme.id === id)!;
  of(old, 'room-rain').animations.deal = flick(); const edited = '2026-12-26T10:00:00.000Z', neon = of(old, 'room-neon'); neon.animations.deal = flick({ speed: 1.5 }); neon.updatedAt = edited;
  const { id: _, ...rain } = structuredClone(of(old, 'room-rain'));
  old.themes.push({ ...rain, id: 'mine', name: 'My rain', updatedAt: edited, table: { ...rain.table, feltColor: '#123456', inscription: 'Friday' }, animations: { ...rain.animations, deal: flick({ curvature: 0.9 }), flop: { preset: 'flop.hologram', parameters: { stagger: 0.2 } } } });
  const before = structuredClone(old), now = validateLibrary(old); assert.equal(now.version, 15);
  assert.deepEqual(of(now, 'room-rain').animations.deal, { preset: 'deal.hologram', parameters: {} }); assert.ok(isOriginal(of(now, 'room-rain')), 'untouched, so its recording still tells the truth');
  const mine = of(now, 'mine'); assert.deepEqual(mine.animations.deal, { preset: 'deal.hologram', parameters: {} }, 'the plain deal’s tuning means nothing to this one'); assert.deepEqual(mine.animations.flop, { preset: 'flop.hologram', parameters: { stagger: 0.2 } }); assert.deepEqual([mine.table.feltColor, mine.table.inscription], ['#123456', 'Friday']);
  for (const theme of before.themes) if (!['room-rain', 'mine'].includes(theme.id)) assert.deepEqual(of(now, theme.id).animations, theme.animations, theme.name);
  assert.deepEqual(validateLibrary(structuredClone(now)), now, 'a second look changes nothing');
});

test('version 14: borrowed effects, decks and companions go home; colours, words and pictures stay', async () => {
  const { isOriginal, colourwayOf } = await import('../src/themes/defaults');
  const of = (library: Library, id: string): Theme => library.themes.find((theme) => theme.id === id)!, ids = (theme: Theme): string[] => Object.values(theme.animations).map((item) => item.preset), play = (...list: string[]): Theme['animations'] => Object.fromEntries((['deal', 'flop', 'turn', 'river'] as const).map((street, index) => [street, { preset: list[index]!, parameters: {} }])) as Theme['animations'];
  const old = structuredClone(createDefaultLibrary()) as unknown as Library; (old as { version: number }).version = 13; const edited = '2026-12-22T10:00:00.000Z', puppy = { ...of(old, 'room-puppy').companion! }, cat = { ...of(old, 'room-cat').companion! };
  const change = (id: string, act: (theme: Theme) => void): void => { const theme = of(old, id); act(theme); theme.updatedAt = edited; };
  // Neon with a puppy, a Hologram deck and other themes' effects; one effect of the house's, tuned.
  change('room-neon', (theme) => { theme.companion = puppy; theme.card.face = 'holo'; theme.card.faceColor = '#0f1a22'; theme.card.back = 'yarn'; theme.table.motif = 'rain'; theme.table.emblem = 'paw'; theme.table.feltColor = '#123456'; theme.table.inscription = 'Friday'; theme.animations = play('deal.puppy', 'flop.decrypt', 'reveal.slam', 'reveal.thunder'); theme.animations.turn.parameters = { speed: 1.25 }; });
  change('room-anime', (theme) => { theme.card.face = 'classic'; theme.card.back = 'image'; theme.card.backImage = 'asset:mine'; theme.animations = play('deal.storm', 'random', 'reveal.final-strike', 'reveal.slam'); });
  change('room-puppy', (theme) => { theme.companion = { ...cat, catCoat: 'calico', coat: 'chocolate' }; theme.animations = play('deal.cat', 'flop.cat', 'turn.cat', 'river.cat'); });
  change('room-cat', (theme) => { delete theme.companion; });
  change('room-salon', (theme) => { theme.card.face = 'pixel'; theme.companion = puppy; theme.animations = play('deal.pixel', 'random', 'random', 'random'); });
  change('room-monte-carlo', (theme) => { theme.card.face = 'native'; theme.table.trimColor = '#ff00ff'; });
  // Two of their own: a look borrowed from everywhere stays, and only what it plays goes home; one with a puppy is the puppy's.
  const { id: _, ...base } = structuredClone(of(createDefaultLibrary(), 'room-monte-carlo')); old.themes.push({ ...base, id: 'mine', name: 'Mine', updatedAt: edited, card: { ...base.card, face: 'cel', back: 'glyph' }, table: { ...base.table, motif: 'chrome', emblem: 'coin' }, animations: play('deal.packet', 'flop.crystal-spread', 'random', 'reveal.pixel') });
  old.themes.push({ ...base, id: 'dog', name: 'Dog', updatedAt: edited, companion: puppy, animations: play('deal.storm', 'flop.puppy', 'turn.puppy', 'river.puppy') });
  const now = validateLibrary(old); assert.equal(now.version, 15);
  const neon = of(now, 'room-neon'), shipped = of(createDefaultLibrary(), 'room-neon'); assert.equal(neon.companion, undefined); assert.deepEqual([neon.card.face, neon.card.faceColor, neon.card.back, neon.table.motif, neon.table.emblem], ['neon', shipped.card.faceColor, 'circuit', 'neon', 'bolt']);
  assert.deepEqual([neon.table.feltColor, neon.table.inscription], ['#123456', 'Friday']); assert.deepEqual(ids(neon), ['deal.storm', 'random', 'reveal.slam', 'random']); assert.deepEqual(neon.animations.turn.parameters, { speed: 1.25 }, 'a choice of the house’s stays, tuning and all');
  const anime = of(now, 'room-anime'); assert.deepEqual([anime.card.face, anime.card.back, anime.card.backImage], ['cel', 'image', 'asset:mine']); assert.deepEqual(ids(anime), ['deal.afterimage', 'flop.skyfall', 'reveal.final-strike', 'reveal.final-strike']);
  const dog = of(now, 'room-puppy'); assert.equal(dog.companion!.kind, 'puppy'); assert.equal(dog.companion!.coat, 'chocolate'); assert.deepEqual(ids(dog), ['deal.puppy', 'flop.puppy', 'turn.puppy', 'river.puppy']);
  assert.equal(of(now, 'room-cat').companion, undefined, 'a cat sent away stays away'); assert.deepEqual(ids(of(now, 'room-cat')), ['deal.cat', 'flop.cat', 'turn.cat', 'river.cat']);
  assert.ok(isOriginal(of(now, 'room-salon')), 'The Salon never had a use for any of it'); assert.equal(of(now, 'room-monte-carlo').card.face, 'native'); assert.equal(of(now, 'room-monte-carlo').table.trimColor, '#ff00ff');
  const mine = of(now, 'mine'); assert.deepEqual([mine.card.face, mine.card.back, mine.table.motif, mine.table.emblem], ['cel', 'glyph', 'chrome', 'coin']); assert.deepEqual(ids(mine), ['deal.storm', 'flop.crystal-spread', 'random', 'random']);
  assert.deepEqual(ids(of(now, 'dog')), ['deal.puppy', 'flop.puppy', 'turn.puppy', 'river.puppy']); assert.ok(of(now, 'dog').companion);
  // What nobody touched is as shipped, a second look changes nothing, and Classic keeps the colourway it wears.
  for (const id of ['room-chrome', 'room-rain', 'room-breach', 'room-arcade']) assert.ok(isOriginal(of(now, id)), id); assert.deepEqual(validateLibrary(structuredClone(now)), now);
  const { CLASSIC_COLOURWAYS } = await import('../src/themes/defaults'); for (const { id, look } of CLASSIC_COLOURWAYS) { const library = structuredClone(createDefaultLibrary()) as unknown as Library; (library as { version: number }).version = 13; Object.assign(of(library, 'room-monte-carlo'), structuredClone(look), { updatedAt: edited }); of(library, 'room-monte-carlo').animations.deal = { preset: 'deal.pixel', parameters: {} }; assert.equal(colourwayOf(of(validateLibrary(library), 'room-monte-carlo'))?.id, id); }
});

test('version 13: Classic, Neon and Chrome begin to surprise, and any effect their owner chose stays', async () => {
  const { CLASSIC_COLOURWAYS, FIXED_UNTIL_V13, isOriginal, colourwayOf } = await import('../src/themes/defaults');
  const v12 = (): Library => { const old = structuredClone(createDefaultLibrary()) as unknown as { version: number; themes: Theme[] }; old.version = 12; for (const [id, key] of [['room-monte-carlo', 'emerald'], ['room-neon', 'room-neon'], ['room-chrome', 'room-chrome']] as const) set(old, id, FIXED_UNTIL_V13[key]!); return old as unknown as Library; };
  const of = (library: Library, id: string): Theme => library.themes.find((theme) => theme.id === id)!, ids = (theme: Theme): string[] => [theme.animations.flop.preset, theme.animations.turn.preset, theme.animations.river.preset];
  const set = (library: unknown, id: string, [flop, turn, river]: readonly string[]): void => { Object.assign(of(library as Library, id).animations, { flop: { preset: flop, parameters: {} }, turn: { preset: turn, parameters: {} }, river: { preset: river, parameters: {} } }); };
  const plain = validateLibrary(v12()); assert.equal(plain.version, 15);
  for (const id of ['room-monte-carlo', 'room-neon', 'room-chrome']) { assert.deepEqual(ids(of(plain, id)), ['random', 'random', 'random'], id); assert.ok(isOriginal(of(plain, id)), `${id} is as shipped, so it has its preview`); }
  // Classic in every colourway, saved by choosing it in the studio; storage gives keys back in another order.
  for (const { id, look } of CLASSIC_COLOURWAYS) {
    const library = v12(), classic = of(library, 'room-monte-carlo'); Object.assign(classic, structuredClone(look), { updatedAt: '2026-12-20T10:00:00.000Z' }); set(library, 'room-monte-carlo', FIXED_UNTIL_V13[id]!);
    classic.table = Object.fromEntries(Object.entries(classic.table).reverse()) as unknown as Theme['table'];
    const after = of(validateLibrary(library), 'room-monte-carlo'); assert.deepEqual(ids(after), ['random', 'random', 'random'], id); assert.equal(colourwayOf(after)?.id, id, 'and still wears it');
  }
  // One street chosen, one tuned, one as shipped: only the last changes. A theme of one's own is never touched.
  const mixed = v12(); set(mixed, 'room-neon', ['flop.grand', 'reveal.fragment-assembly', 'reveal.crystallization']); const neon = of(mixed, 'room-neon'); neon.updatedAt = '2026-12-20T10:00:00.000Z';
  const schema = (await import('../src/animation/registry')).getPreset('reveal.fragment-assembly')!.parameters[0]!; neon.animations.turn.parameters = { [schema.key]: schema.default === schema.max ? schema.min : schema.max };
  mixed.themes.push({ ...structuredClone(of(v12(), 'room-chrome')), id: 'mine', name: 'Mine' });
  // Classic in its owner's own green, on the effects it came with.
  of(mixed, 'room-monte-carlo').table.feltColor = '#123456'; of(mixed, 'room-monte-carlo').updatedAt = '2026-12-20T10:00:00.000Z';
  const kept = validateLibrary(mixed); assert.deepEqual(ids(of(kept, 'room-neon')), ['flop.grand', 'reveal.fragment-assembly', 'random']); assert.deepEqual(ids(of(kept, 'mine')), [...FIXED_UNTIL_V13['room-chrome']!]);
  assert.deepEqual(ids(of(kept, 'room-monte-carlo')), ['random', 'random', 'random']); assert.equal(of(kept, 'room-monte-carlo').table.feltColor, '#123456');
  // Once: choosing the old effect again afterwards is a choice.
  set(kept, 'room-neon', FIXED_UNTIL_V13['room-neon']!); assert.deepEqual(ids(of(validateLibrary(kept), 'room-neon')), [...FIXED_UNTIL_V13['room-neon']!]);
});
