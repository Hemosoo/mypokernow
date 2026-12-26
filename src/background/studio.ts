/** The studio, in the tab it already has or else in a new one. Asking Chrome for our own pages needs no permission. */
export async function openStudio(): Promise<void> {
  const url = chrome.runtime.getURL('index.html');
  try {
    const open = (await chrome.runtime.getContexts?.({ contextTypes: ['TAB'] }))?.find(({ documentUrl, tabId }) => documentUrl?.split(/[?#]/)[0] === url && tabId >= 0);
    if (open) { await chrome.tabs.update(open.tabId, { active: true }); await chrome.windows?.update(open.windowId, { focused: true }); return; }
  } catch { /* A tab that closed a moment ago: open a new one. */ }
  await chrome.tabs.create({ url });
}
