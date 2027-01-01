// The tests play during the 40C3, whenever they run: badges, rankings and the Wrapped depend on its days.
export function shift(ms) {
  const Real = Date
  globalThis.Date = class extends Real {
    constructor(...a) { a.length ? super(...a) : super(Real.now() + ms) }
    static now() { return Real.now() + ms }
  }
}
export const ms = Number(process.env.CLOCK_SHIFT ??= Date.parse('2026-12-29T14:00:00+01:00') - Date.now())
shift(ms)
