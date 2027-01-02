/** The small label behind a teammate's name on the map: how old their position is. */
export function teammateAge(
  updatedAt: number | undefined,
  now = Date.now(),
  lang = document.documentElement.lang,
): { text: string; stale: boolean } {
  const ageMs = updatedAt && Number.isFinite(updatedAt) ? Math.max(0, now - updatedAt) : 0;
  const pick = (zh: string, ja: string, en: string, fr: string) =>
    lang.startsWith('zh') ? zh : lang.startsWith('ja') ? ja : lang.startsWith('fr') ? fr : en;
  const mins = Math.floor(ageMs / 60_000);
  let text: string;
  if (ageMs < 90_000) text = pick('現在', '現在', 'Now', 'À l’instant');
  else if (mins < 60) text = pick(`${mins} 分鐘前`, `${mins}分前`, `${mins} min ago`, `Il y a ${mins} min`);
  else text = pick(`${Math.floor(mins / 60)} 小時前`, `${Math.floor(mins / 60)}時間前`, `${Math.floor(mins / 60)} h ago`, `Il y a ${Math.floor(mins / 60)} h`);
  return { text, stale: ageMs >= 180_000 };
}

export const SOS_COLOR = '#dc2626';
/** An old position is grey, so that nobody takes it for where the teammate is now. */
export const STALE_COLOR = '#94a3b8';

/** The color of a teammate's pin on the map. */
export function teammatePinColor(teammate: { color?: string; sos?: boolean }, stale: boolean): string {
  if (teammate.sos) return SOS_COLOR;
  return stale ? STALE_COLOR : teammate.color || '#7c3aed';
}

/** Without a connection no new positions arrive, so maps redraw the labels this often themselves. */
export const TEAMMATE_AGE_REFRESH_MS = 30_000;
