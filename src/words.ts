// Words with a meaning in a sum: "3 thousand", "3 weeks", "today". Keys are lower case, without Arabic vowel signs.
const table = <T,>(...rows: [T, string][]) => new Map(rows.flatMap(([v, words]) => words.split(' ').map((w): [string, T] => [w, v])))

/** After a space or right behind the number: 3 thousand, 3 آلاف */
export const SCALES = table([1e3, 'thousand ألف الف آلاف الاف ألفا الفا'], [1e6, 'million مليون ملايين مليونا'], [1e9, 'billion مليار مليارات مليارا'])
/** Only right behind the number. A small m is left alone: "5m" is more likely metres. */
export const SHORT_SCALES = new Map([['k', 1e3], ['K', 1e3], ['M', 1e6], ['bn', 1e9]])

export type Unit = 'day' | 'week' | 'month' | 'year'
export const UNITS = table<Unit>(['day', 'day days يوم يوما أيام ايام'], ['week', 'week weeks أسبوع اسبوع أسبوعا اسبوعا أسابيع اسابيع'],
  ['month', 'month months شهر شهرا أشهر اشهر شهور'], ['year', 'year years سنة سنه سنوات سنين عام عاما أعوام اعوام'])
/** One word for two: يومين */
export const PAIRS = table<Unit>(['day', 'يومين يومان'], ['week', 'أسبوعين اسبوعين أسبوعان اسبوعان'], ['month', 'شهرين شهران'], ['year', 'سنتين سنتان عامين عامان'])
export const TODAY = new Set(['today', 'اليوم'])
export const OF = new Set(['of', 'من'])

export const plain = (w: string) => w.toLowerCase().replace(/[\u064b-\u0652]/g, '')
