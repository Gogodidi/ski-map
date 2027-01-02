import { createHash } from 'node:crypto';

export class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const fail = (status, code) => {
  throw new ApiError(status, code);
};
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Trims, drops control and bidi-override characters, and cuts on a whole visible character. */
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // toWellFormed: half an emoji would make the whole team's reply unreadable on an iPhone.
  const text = value.toWellFormed().replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim();
  const limit = Math.max(32, max * 4);
  let out = '';
  for (const { segment } of [...new Intl.Segmenter().segment(text)].slice(0, max)) {
    if (out.length + segment.length > limit) break;
    out += segment;
  }
  return out;
}

export const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Counts per address in this instance's memory. Keeps guessing invite codes impractical. */
export class RateLimiter {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }
  entry(key, now) {
    const e = this.hits.get(key);
    return e && now - e.start < this.windowMs ? e : null;
  }
  /** Counts first, so that guesses sent all at once are counted too. Returns false over the limit. */
  take(key, now) {
    let e = this.entry(key, now);
    if (!e) {
      // Oldest first. Dropping everything would give every guesser a fresh start.
      if (this.hits.size >= 50_000) this.hits.delete(this.hits.keys().next().value);
      e = { start: now, count: 0 };
      this.hits.delete(key);
      this.hits.set(key, e);
    }
    if (e.count >= this.max) return false;
    e.count += 1;
    return true;
  }
  giveBack(key, now) {
    const e = this.entry(key, now);
    if (e) e.count -= 1;
  }
}
