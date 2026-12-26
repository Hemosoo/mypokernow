import { loadLibrary, saveLibrary, subscribeLibrary } from '../storage/library';
import type { Library } from '../types';

/** The name of the shortcut in the manifest. */
export const TOGGLE = 'toggle-theme';

/** The icon says when PokerNow's own table is showing, so nobody wonders where their theme went. */
function show({ settings }: Pick<Library, 'settings'>): void {
  void chrome.action.setBadgeBackgroundColor({ color: '#5b5348' }).catch(() => {});
  void chrome.action.setBadgeText({ text: settings.enabled ? '' : 'off' }).catch(() => {});
}

/** One key press between your theme and PokerNow's own table, from anywhere in Chrome. Nothing else is changed. */
export async function toggle(): Promise<void> {
  const library = await loadLibrary();
  await saveLibrary({ ...library, settings: { ...library.settings, enabled: !library.settings.enabled } });
}

export function watchPower(): void {
  chrome.commands?.onCommand.addListener((command) => { if (command === TOGGLE) void toggle().catch(() => {}); });
  subscribeLibrary(show); void loadLibrary().then(show).catch(() => {});
}
