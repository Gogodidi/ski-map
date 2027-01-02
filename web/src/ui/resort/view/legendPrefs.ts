const KEY = 'skiresort:legend-off';
const KNOWN = ['1', '1.5', '2', '3', 'lift'];

/** What the person switched off in the legend. Kept for every resort, as people ski at one level. */
export function readLegendOff(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? KNOWN.filter((key) => raw.includes(key)) : [];
  } catch {
    return [];
  }
}

export function rememberLegendOff(keys: readonly string[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(keys));
  } catch {
    // Without storage the choice lasts until the map closes
  }
}

const HIDE_CLOSED_KEY = 'skiresort:hide-closed';

export function readHideClosed(): boolean {
  try {
    return window.localStorage.getItem(HIDE_CLOSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberHideClosed(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(HIDE_CLOSED_KEY, '1');
    else window.localStorage.removeItem(HIDE_CLOSED_KEY);
  } catch {
    // Without storage the choice lasts until the map closes
  }
}
