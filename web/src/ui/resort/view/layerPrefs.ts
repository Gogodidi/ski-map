import { LAYER_ORDER, type LayerState } from './resortViewTypes.ts';

const KEY = 'skiresort:layers';
/** Before every layer was remembered, only this one was: "1" meant no place names. */
const OLD_NAMES_OFF_KEY = 'skiresort:names-off';

/** What the person switched on or off themselves. Everything else keeps the default of the resort. */
export function readLayerChoices(): Partial<LayerState> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    const saved = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const choices: Partial<LayerState> = {};
    if (window.localStorage.getItem(OLD_NAMES_OFF_KEY) === '1') choices.labels = false;
    for (const key of LAYER_ORDER) {
      const value = saved[key];
      if (typeof value === 'boolean') choices[key] = value;
    }
    return choices;
  } catch {
    return {};
  }
}

export function rememberLayerChoice(key: keyof LayerState, on: boolean): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readLayerChoices(), [key]: on }));
    window.localStorage.removeItem(OLD_NAMES_OFF_KEY);
  } catch {
    // Without storage the choice lasts until the map closes
  }
}
