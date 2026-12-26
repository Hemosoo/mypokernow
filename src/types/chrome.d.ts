interface ChromeStorageChange {oldValue?: unknown; newValue?: unknown}
declare const chrome: {
  runtime: {id?: string; getContexts?(filter: {contextTypes: string[]}): Promise<{documentUrl?: string; tabId: number; windowId: number}[]>; onInstalled?: { addListener(listener: (details: { reason: string }) => void): void };
    getURL(path: string): string; lastError?: {message?: string}; sendMessage(message: unknown): Promise<unknown>; onMessage: {addListener(callback: (message: unknown, sender: {id?: string; tab?: {id?: number}; url?: string}, sendResponse: (response: unknown) => void) => true | void): void; removeListener(callback: (message: unknown, sender: {id?: string; tab?: {id?: number}; url?: string}, sendResponse: (response: unknown) => void) => true | void): void}};
  action: {onClicked: {addListener(callback: () => void): void}; setBadgeText(details: {text: string}): Promise<void>; setBadgeBackgroundColor(details: {color: string}): Promise<void>; setTitle(details: {title: string}): Promise<void>};
  commands?: {onCommand: {addListener(callback: (command: string) => void): void}; getAll(): Promise<{name?: string; shortcut?: string}[]>};
  tabs: {create(options: {url: string}): Promise<unknown>; update(tabId: number, options: {active: boolean}): Promise<unknown>; sendMessage(tabId: number, message:unknown): Promise<unknown>};
  windows?: {update(windowId: number, options: {focused: boolean}): Promise<unknown>};
  storage: {
    session: {get(keys: string | string[] | null): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>};
    local: {get(keys: string | string[] | null): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>};
    onChanged: {addListener(callback: (changes: Record<string, ChromeStorageChange>, area: string) => void): void; removeListener(callback: (changes: Record<string, ChromeStorageChange>, area: string) => void): void};
  };
};
