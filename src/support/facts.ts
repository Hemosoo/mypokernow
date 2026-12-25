import { clean } from '../salon/preferences';
import { inspectRuntime, isExtensionStudio } from '../storage/diagnostics';
import type { Library } from '../types';
import { VERSION } from '../version';
import { problemStore, readProblems } from './problems';
import type { Facts } from './report';

interface Hints { brands?: { brand: string; version: string }[]; fullVersionList?: { brand: string; version: string }[]; platform?: string; platformVersion?: string; architecture?: string }
type HintedNavigator = Navigator & { deviceMemory?: number; userAgentData?: Hints & { getHighEntropyValues?(names: string[]): Promise<Hints> } };

async function browser(): Promise<string> {
  const { userAgentData, userAgent } = navigator as HintedNavigator;
  let hints: Hints | undefined = userAgentData;
  try { hints = await userAgentData?.getHighEntropyValues?.(['fullVersionList', 'platformVersion', 'architecture']) ?? hints; } catch { /* The short form will do. */ }
  const brands = (hints?.fullVersionList ?? hints?.brands ?? []).filter(({ brand }) => !/not.*brand/i.test(brand)), named = brands.find(({ brand }) => brand !== 'Chromium') ?? brands[0];
  return named ? `${named.brand} ${named.version} on ${[hints?.platform, hints?.platformVersion, hints?.architecture].filter(Boolean).join(' ')}` : userAgent;
}
function graphics(): string {
  const canvas = document.createElement('canvas'); let gl: WebGL2RenderingContext | null = null;
  try { gl = canvas.getContext('webgl2'); } catch { /* Said below. */ }
  if (!gl) return 'no 3D graphics in this browser';
  const info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return name;
}
const inTime = <T,>(work: Promise<T>, otherwise: T, ms = 2500): Promise<T> => Promise.race([work.catch(() => otherwise), new Promise<T>((done) => { window.setTimeout(() => done(otherwise), ms); })]);

/** What is left to say if reading the rest fails. */
export const least = (): Facts => ({ version: VERSION, extension: isExtensionStudio(), tables: [], problems: [], computer: [`Browser: ${navigator.userAgent}`], systemReducedMotion: false });

/** Everything a report can say about this computer. Read when a report is being written, and shown to its author first. */
export async function gather(library?: Library): Promise<Facts> {
  const extension = isExtensionStudio(), store = extension ? problemStore() : undefined;
  const [inspection, about, problems, room] = await Promise.all([
    inTime(inspectRuntime(), { context: 'extension' as const, statuses: [] }), inTime(browser(), navigator.userAgent), inTime(store?.read() ?? Promise.resolve([]), []),
    inTime(extension ? chrome.storage.local.get('pnc.salon') : Promise.resolve({}), {}),
  ]);
  const { hardwareConcurrency, deviceMemory } = navigator as HintedNavigator;
  return { version: VERSION, extension, ...(library ? { library } : {}), tables: inspection.statuses, room: clean((room as Record<string, unknown>)['pnc.salon']), problems: readProblems(problems),
    systemReducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    computer: [`Browser: ${about}`, `Window ${window.innerWidth}×${window.innerHeight}, screen ${window.screen.width}×${window.screen.height} at ${Number(window.devicePixelRatio.toFixed(2))}x`,
      `Computer: ${hardwareConcurrency} cores${deviceMemory ? `, ${deviceMemory} GB or more` : ''}`, `Graphics: ${graphics()}`] };
}
