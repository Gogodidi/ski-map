import { describe, expect, it } from 'vitest';
import { SOS_COLOR, STALE_COLOR, teammateAge, teammatePinColor } from '../../src/core/teammateAge.ts';

const now = 1_800_000_000_000;
const text = (ageMs: number, lang: string) => teammateAge(now - ageMs, now, lang).text;

describe('teammateAge', () => {
  it('speaks the language of the page', () => {
    expect(['zh-Hant', 'ja', 'en', 'fr'].map((l) => text(10_000, l))).toEqual(['現在', '現在', 'Now', 'À l’instant']);
    expect(['zh-Hant', 'ja', 'en', 'fr'].map((l) => text(5 * 60_000, l))).toEqual(['5 分鐘前', '5分前', '5 min ago', 'Il y a 5 min']);
    expect(['zh-Hant', 'ja', 'en'].map((l) => text(125 * 60_000, l))).toEqual(['2 小時前', '2時間前', '2 h ago']);
  });

  it('marks positions of three minutes and older as stale', () => {
    expect(teammateAge(now - 179_000, now, 'en').stale).toBe(false);
    expect(teammateAge(now - 180_000, now, 'en').stale).toBe(true);
  });

  it('makes old positions grey and a call for help red, however old', () => {
    expect(teammatePinColor({ color: '#059669' }, false)).toBe('#059669');
    expect(teammatePinColor({ color: '#059669' }, true)).toBe(STALE_COLOR);
    expect(teammatePinColor({ color: '#059669', sos: true }, true)).toBe(SOS_COLOR);
  });
});
