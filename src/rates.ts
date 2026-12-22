// Exchange rates: how much of each currency one US dollar buys.
export type Rates = Record<string, string>
export interface Quotes { date: string; rates: Rates }

/** Rates that come with the app, until newer ones are fetched. */
export const BUILT_IN: Quotes = { date: '2026-12-22', rates: {
  USD: '1', LBP: '89804.372000000003', EUR: '0.93584341', SAR: '3.75', AED: '3.6725', EGP: '53.949765', JOD: '0.709', KWD: '0.31180164',
  QAR: '3.64', BHD: '0.376', OMR: '0.38490616', IQD: '1518.4099', TRY: '51.466323', GBP: '0.78360902', CAD: '1.4362829', AUD: '1.5423228',
  CHF: '0.86613454', SEK: '10.51', NOK: '9.9643787', DKK: '6.995061', JPY: '161.57284', CNY: '6.7075572', INR: '92.511686', RUB: '82.748357',
  BRL: '5.6433188', MAD: '10.356728', DZD: '140.15863', TND: '3.1089427', LYD: '6.5589119', SDG: '600.21821', YER: '236.55956', IRR: '2032536.5',
} }
export const CODES = Object.keys(BUILT_IN.rates)

const isRate = (x: unknown) => Number.isFinite(Number(x)) && Number(x) > 0
/** Keeps what is usable of stored or fetched rates; null if that isn't a full set. */
export function cleanQuotes(x: unknown): Quotes | null {
  const q = x as Quotes | null
  if (!q || typeof q.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(q.date) || typeof q.rates !== 'object' || !q.rates) return null
  if (!CODES.every(c => isRate(q.rates[c]))) return null
  return { date: q.date, rates: Object.fromEntries(CODES.map(c => [c, String(q.rates[c])])) }
}
export const cleanOwn = (x: unknown): Rates => typeof x !== 'object' || !x ? {} : Object.fromEntries(Object.entries(x).filter(([c, v]) => CODES.includes(c) && c !== 'USD' && isRate(v)).map(([c, v]) => [c, String(v)]))

/** Today's rates. Nothing about the user is sent: it is the same public file for everybody. */
export async function fetchQuotes(): Promise<Quotes> {
  const r = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json', { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) })
  const x: { date?: unknown; usd?: Record<string, number> } = await r.json()
  const q = cleanQuotes({ date: x.date, rates: Object.fromEntries(CODES.map(c => [c, new Intl.NumberFormat('en', { useGrouping: false, maximumSignificantDigits: 8 }).format(x.usd?.[c.toLowerCase()] ?? 0)])) })
  if (!q) throw new Error('unexpected rates')
  return q
}
