const DUSK_HOUR = 19;
const NIGHT_HOURS = 11;

/** In-world time for a Night's progress: dusk at 19:00, dawn at 06:00. */
export function nightClockLabel(nightProgress: number): string {
  const p = Math.min(1, Math.max(0, Number.isFinite(nightProgress) ? nightProgress : 0));
  const totalMinutes = Math.round((DUSK_HOUR + p * NIGHT_HOURS) * 60) % (24 * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}
