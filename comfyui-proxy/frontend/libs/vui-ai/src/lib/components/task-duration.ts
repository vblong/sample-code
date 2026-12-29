const plural = (count: number, unit: string) =>
  `${count} ${unit}${count === 1 ? '' : 's'}`;

/**
 * Minutes as people say them, with at most two units: "45 minutes", "1 hour 30 minutes",
 * "1 day 1 hour". Whole hours and days are never shown as minutes.
 */
export function formatDuration(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  if (total < 60) return plural(total, 'minute');

  if (total < 24 * 60) {
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return rest
      ? `${plural(hours, 'hour')} ${plural(rest, 'minute')}`
      : plural(hours, 'hour');
  }

  let days = Math.floor(total / (24 * 60));
  let hours = Math.round((total % (24 * 60)) / 60);
  if (hours === 24) {
    days += 1;
    hours = 0;
  }
  return hours
    ? `${plural(days, 'day')} ${plural(hours, 'hour')}`
    : plural(days, 'day');
}

/**
 * The line that tells users roughly how long a task takes, or null without an estimate.
 * It is only an idea of the duration: it does not change while an order runs.
 */
export function estimateText(minutes: number | null | undefined): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) {
    return null;
  }
  return `It should take about ${formatDuration(minutes)}`;
}
