// Words with a meaning in a sum: "3 thousand", "خمسة زائد ثلاثة", "every month", "today".

// The same words come by at every key
const seen = new Map<string, string>()
/** Lower case, without vowel signs, and one spelling for letters people write in several ways: مئة and مية are "ميه". */
export function plain(w: string): string {
  let p = seen.get(w)
  if (p === undefined) {
    p = w.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ئؤ]/g, 'ي')
    if (seen.size > 5000) seen.clear()
    seen.set(w, p)
  }
  return p
}
const table = <T,>(...rows: [T, string][]) => new Map(rows.flatMap(([v, words]) => words.split(' ').map((w): [string, T] => [plain(w), v])))
const list = (words: string) => new Set(words.split(' ').map(plain))

/** After a space or right behind the number: 3 thousand, 3 آلاف */
export const SCALES = table([1e3, 'thousand ألف آلاف ألفا تلاف'], [1e6, 'million مليون ملايين مليونا'], [1e9, 'billion مليار مليارات مليارا'])
/** Only right behind the number. A small m is left alone: "5m" is more likely metres. */
export const SHORT_SCALES = new Map([['k', 1e3], ['K', 1e3], ['M', 1e6], ['bn', 1e9]])

const HUNDREDS = ['ثلاث ثلث تلت تلات', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان ثماني ثمن تمن تمان', 'تسع']
export const NUMBERS = table([1, 'واحد واحدة أحد إحدى'], [2, 'اثنان اثنين اثنتان اثنتين اثنا اثني اثنتا اثنتي اتنين تنين ثنين'], [3, 'ثلاث ثلاثة تلات تلاتة'], [4, 'أربع أربعة'], [5, 'خمس خمسة'], [6, 'ست ستة'],
  [7, 'سبع سبعة'], [8, 'ثمان ثماني ثمانية تمان تمانية'], [9, 'تسع تسعة'], [10, 'عشر عشرة'],
  [11, 'حدعش احدعش حداعش حداشر احداشر حدعشر'], [12, 'طنعش اتنعش اطنعش طنعشر اتنعشر اتناشر طناشر'], [13, 'تلتعش تلاتعش ثلاثطعش تلتعشر تلاتعشر تلطعش تلطعشر تلتاشر'], [14, 'أربعتعش أربعطعش أربعتعشر أربعطعشر'], [15, 'خمستعش خمسطعش خمستعشر خمسطعشر'], [16, 'ستعش سطعش ستعشر سطعشر'], [17, 'سبعتعش سبعطعش سبعتعشر سبعطعشر'], [18, 'تمنتعش تمنطعش تمنتعشر تمنطعشر ثمنتعشر'], [19, 'تسعتعش تسعطعش تسعتعشر تسعطعشر'],
  [20, 'عشرون عشرين'], [30, 'ثلاثون ثلاثين تلاتين'], [40, 'أربعون أربعين'], [50, 'خمسون خمسين'], [60, 'ستون ستين'], [70, 'سبعون سبعين'], [80, 'ثمانون ثمانين تمانين تمنين'], [90, 'تسعون تسعين'],
  [100, 'مئة مائة'], [200, 'مئتان مئتين مائتان مائتين مئتي مائتي مئتا'], ...HUNDREDS.map((w, i): [number, string] => [(i + 3) * 100, w.split(' ').flatMap(x => [x + 'مئة', x + 'مائة']).join(' ')]),
  [2e3, 'ألفان ألفين ألفي'], [2e6, 'مليونان مليونين'], [2e9, 'ملياران مليارين'], ...[...SCALES].filter(([w]) => !/[a-z]/.test(w)).map(([w, v]): [number, string] => [v, w]))
/** Numbers that are also everyday words; on their own they stay words. مية is also "water", ست "lady". */
export const SHY = new Set(['واحد', 'واحدة', 'واحده', 'أحد', 'احد', 'إحدى', 'ست', 'سبع', 'ألف', 'الف', 'مية', 'ميه'])
/** "خمس" is five, but "خمس 100" and "خمس المئة" are a fifth */
export const PARTS = new Map([['خمس', 5], ['سبع', 7], ['تسع', 9], ['عشر', 10]])
export const THREE = list('ثلاثة ثلاث تلات تلاتة تلت')
export const FRACTIONS = table<[number, number]>([[1, 6], 'سدس'], [[1, 2], 'نصف نص'], [[1, 3], 'ثلث تلت'], [[2, 3], 'ثلثا ثلثي ثلثين تلتين'], [[1, 4], 'ربع'])

/** Between two values. */
export const OPERATORS = table(['+', 'زائد زايد plus'], ['-', 'ناقص minus'], ['*', 'ضرب مضروب مضروبة بسعر times'], ['/', 'تقسيم مقسوم مقسومة divided'])
/** "500 على 4", but "11% على 500" is a part of 500. */
export const ON = plain('على')
export const PERCENT = list('بالمئة بالمائة percent')
export const CENTS = list('سنت سنتا cent cents')

/** Month names, as "3 نيسان" and "April 3" */
export const MONTHS = table(...([['january jan يناير جانفي', 'كانون_الثاني كانون_ثاني كانون_تاني كانون_التاني'], ['february feb فبراير شباط فيفري'], ['march mar مارس آذار'], ['april apr أبريل ابريل إبريل نيسان أفريل'], ['may مايو أيار نوار'], ['june jun يونيو يونيه حزيران جوان'],
  ['july jul يوليو يوليه تموز جويلية'], ['august aug أغسطس آب أوت'], ['september sep sept سبتمبر أيلول'], ['october oct أكتوبر', 'تشرين_الأول تشرين_أول'], ['november nov نوفمبر', 'تشرين_الثاني تشرين_ثاني تشرين_تاني تشرين_التاني'], ['december dec ديسمبر', 'كانون_الأول كانون_أول']]
  .map((w, i): [number, string] => [i + 1, w.join(' ')])))
/** "5 أيام عمل" */
export const WORK = list('عمل شغل دوام')
export const AGE = list('عمر عمري عمره عمرها عمرك العمر مواليد مولود مولودة ولد ولدت انولد انولدت خلق خلقت خلقان born birthday age aged')

export type Unit = 'day' | 'week' | 'month' | 'year'
export const UNITS = table<Unit>(['day', 'day days يوم يوما أيام'], ['week', 'week weeks أسبوع أسبوعا أسابيع'],
  ['month', 'month months شهر شهرا أشهر شهور'], ['year', 'year years سنة سنوات سنين عام عاما أعوام'])
/** One word for two: يومين */
export const PAIRS = table<Unit>(['day', 'يومين يومان'], ['week', 'أسبوعين أسبوعان'], ['month', 'شهرين شهران'], ['year', 'سنتين سنتان عامين عامان'])
/** "كل شهر", "every 3 months" */
export const EVERY = list('كل every each per a')
export const PERIODS = table<Unit>(['day', 'يوميا daily باليوم يومي يومية لليوم'], ['week', 'أسبوعيا weekly بالأسبوع أسبوعي أسبوعية للأسبوع'], ['month', 'شهريا monthly بالشهر شهري شهرية للشهر'], ['year', 'سنويا yearly annually بالسنة سنوي سنوية للسنة'])
/** "على مدى سنتين", "for 2 years" */
export const DURING = list('لمدة مدة خلال طوال طيلة for over during')
export const SPAN = list('مدى مدار')
/** How many of the first unit there are in the second. A month is 30 days when counting by the day; a year is 52 weeks. */
export const PER: Record<Unit, Record<Unit, [number, number]>> = {
  day: { day: [1, 1], week: [7, 1], month: [30, 1], year: [365, 1] },
  week: { day: [1, 7], week: [1, 1], month: [52, 12], year: [52, 1] },
  month: { day: [1, 30], week: [12, 52], month: [1, 1], year: [12, 1] },
  year: { day: [1, 365], week: [1, 52], month: [1, 12], year: [1, 1] },
}
/** In days from today */
export const TODAY = table([0, 'today اليوم'], [1, 'tomorrow غدا بكرا بكرة'], [-1, 'yesterday أمس امبارح مبارح'])
export const OF = list('of من')

/** Parts of an hour, in seconds. The single letters only count in "2h 30m". */
export const CLOCK = table([3600, 'ساعة ساعات ساعه hour hours hr hrs h'], [60, 'دقيقة دقائق دقايق minute minutes min mins'], [1, 'ثانية ثواني ثوان second seconds sec secs'])
export const CLOCK_SHORT = new Map([['m', 60], ['s', 1]])
export const CLOCK_PAIRS = table([3600, 'ساعتين ساعتان'], [60, 'دقيقتين دقيقتان'], [1, 'ثانيتين ثانيتان'])
export const HALF_DAY = table([0, 'am ص صباحا الصبح فجرا'], [12, 'pm م مساء ظهرا الظهر عصرا العصر المسا'])
export const TILL = list('إلى حتى لحد to until till')

/** Currencies; the first word alone, or with the word behind it: "ليرة", "ليرة تركية". A "دينار" alone could be any of six. */
export const CURRENCIES = table(['USD', 'USD usd دولار دولارا دولارات dollar dollars $'], ['LBP', 'LBP lbp ليرة ليرات'], ['EUR', 'EUR eur يورو euro euros €'], ['GBP', 'GBP gbp £'], ['SAR', 'SAR sar ريال ريالات'],
  ['AED', 'AED aed درهم دراهم'], ['EGP', 'EGP egp جنيه جنيها جنيهات'], ['JPY', 'JPY ين ¥'], ['CNY', 'CNY يوان'], ['RUB', 'RUB روبل'], ['CHF', 'CHF'], ['INR', 'INR روبية'])
export const CURRENCY_PAIRS = table(...([['USD', 'دولار+أمريكي دولار+أميركي دولارا+أمريكيا'], ['CAD', 'دولار+كندي'], ['AUD', 'دولار+أسترالي'], ['LBP', 'ليرة+لبنانية ليرة+لبناني'], ['TRY', 'ليرة+تركية ليرة+تركي'],
  ['SAR', 'ريال+سعودي'], ['QAR', 'ريال+قطري'], ['OMR', 'ريال+عماني'], ['YER', 'ريال+يمني'], ['IRR', 'ريال+إيراني'], ['AED', 'درهم+إماراتي'], ['MAD', 'درهم+مغربي'], ['EGP', 'جنيه+مصري'], ['GBP', 'جنيه+استرليني جنيه+إسترليني'], ['SDG', 'جنيه+سوداني'],
  ['KWD', 'دينار+كويتي'], ['JOD', 'دينار+أردني'], ['BHD', 'دينار+بحريني'], ['IQD', 'دينار+عراقي'], ['TND', 'دينار+تونسي'], ['DZD', 'دينار+جزائري'], ['LYD', 'دينار+ليبي'], ['CHF', 'فرنك+سويسري'], ['SYP', 'ليرة+سورية ليرة+سوري']] as [string, string][]))
export const INTO = list('إلى to into in')
/** Ways to show a whole number. */
export const BASES = table([16, 'hex hexadecimal ستعشري'], [2, 'bin binary ثنائي'], [8, 'oct octal'], [10, 'dec decimal عشري'])
/** Letters that stand for the number to be found: 5x + 3 = 18 */
export const UNKNOWN = /(?<![\p{L}\p{M}_])[xyzسص](?![\p{L}\p{M}\p{Nd}_]|\s*[\d.$])/iu

/** "كيلو الخس ب2000، نصف كيلو بقديش؟": what is asked, and what things are sold by, with how much of the smallest one it holds. */
export const HOW_MUCH = list('بقديش قديش بقداش قداش بكم كم بكام كام بأديش أديش')
export const MEASURES = table<[string, number]>([['g', 1], 'غرام غراما غرامات جرام جراما جرامات غ g'], [['g', 1e3], 'كيلو كيلوات كيلوغرام كيلوجرام كغ كغم kg'], [['g', 1e6], 'طن أطنان'],
  [['ml', 1], 'مل ملل ml'], [['ml', 1e3], 'لتر ليتر لترات ليترات'], [['g', 28.349523125], 'أونصة أونصات'], [['g', 453.59237], 'باوند'], [['cm', 1], 'سم سنتيمتر cm'], [['cm', 100], 'متر أمتار مترا'], [['cm', .1], 'ملم مم mm'], [['cm', 2.54], 'إنش انش'], [['cm', 30.48], 'قدم'], [['cm', 160934.4], 'ميل أميال'], [['cm', 1e5], 'كم كيلومتر كيلومترات km'],
  [['one', 1], 'حبة حبات قطعة قطع'], [['one', 12], 'دزينة دزينات'], ...['علبة علب', 'كيس أكياس', 'ربطة ربطات', 'قنينة قناني', 'صندوق صناديق', 'كرتونة كراتين', 'باكيت باكيتات', 'تنكة تنكات'].map((w): [[string, number], string] => [[w, 1], w]))

export const MEASURE_PAIRS = new Map([['كيلوين', 'كيلو'], ['لترين', 'لتر'], ['ليترين', 'لتر'], ['مترين', 'متر'], ['دزينتين', 'دزينة'], ['حبتين', 'حبة']].map(([a, b]) => [a, plain(b)]))
export const TEMPERATURES = table(['°C', 'مئوية سيلسيوس سلزيوس celsius'], ['°F', 'فهرنهايت fahrenheit'])
/** "متوسط 10 و 20 و 30" */
export const LISTS = table(['avg', 'متوسط معدل المتوسط المعدل average'], ['max', 'أكبر الأكبر'], ['min', 'أصغر الأصغر'])
/** Functions that people write without brackets: "sin 90" */
export const BARE = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log', 'log2', 'ln', 'sqrt', 'cbrt', 'exp', 'abs'])
export const LEFT_OVER = list('باقي الباقي بقي بقى بيبقى يبقى ضل بيضل ضايل')
