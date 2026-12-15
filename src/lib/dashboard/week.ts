/**
 * Monday-first ISO dates (YYYY-MM-DD) of the week that contains `anchorIso`.
 * Pure date maths in UTC, so it behaves the same on the server and in the browser.
 */
export function weekDaysFor(anchorIso: string, dayCount: number): string[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorIso);
  if (!match) return [];

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const anchor = new Date(Date.UTC(year, month - 1, day));
  const mondayOffset = (anchor.getUTCDay() + 6) % 7;
  const monday = Date.UTC(year, month - 1, day - mondayOffset);

  return Array.from({ length: dayCount }, (_, index) =>
    new Date(monday + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
}
