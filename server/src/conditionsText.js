const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export const decode = (text) =>
  text
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
      if (code) return code <= 0x10ffff ? String.fromCodePoint(code) : '';
      return ENTITIES[name] ?? all;
    })
    .replace(/\s+/g, ' ')
    .trim();

/** "9:05" as minutes after midnight, or null. */
export function minutes(text) {
  const [, h, m] = /^(\d{1,2}):(\d{2})$/.exec(text ?? '') ?? [];
  return h === undefined ? null : Number(h) * 60 + Number(m);
}

export const clockText = (value) =>
  value === null ? null : `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
