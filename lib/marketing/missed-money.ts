const WEEKS_PER_MONTH = 52 / 12;

/** Plain multiplication of the visitor's own numbers. */
export function missedMoney(callsPerWeek: number, jobValue: number, bookedPercent: number) {
  return Math.round(callsPerWeek * WEEKS_PER_MONTH * (bookedPercent / 100) * jobValue);
}

/** Jobs a month that would pay for the plan. */
export function jobsToCover(monthlyPrice: number, jobValue: number) {
  return Math.ceil(monthlyPrice / jobValue);
}
