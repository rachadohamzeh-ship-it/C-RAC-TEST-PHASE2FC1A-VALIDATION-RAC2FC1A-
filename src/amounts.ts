// What "7 أيام كم ساعة" can ask about: every unit by the names people use.
import { plain } from './words'

/** `size` in the first unit of its kind, as "a" or "a/b" */
export interface Named { kind: string; size: string; id: string }
/** One name for 1 or 11 and up, one for 3 to 10; then other spellings. "_" is a space. */
const rows: [kind: string, size: string, names: string][] = [
  // a month counts as 30 days and a year as 365; between months and years it is always 12
  ['time', '1', 'ثانية ثواني ثوان seconds second sec'], ['time', '1/1000', 'ملي_ثانية ميلي_ثانية milliseconds ms'], ['time', '60', 'دقيقة دقائق دقايق minutes minute min'], ['time', '3600', 'ساعة ساعات hours hour hr'],
  ['time', '86400', 'يوم أيام يوما days day'], ['time', '604800', 'أسبوع أسابيع أسبوعا weeks week'], ['time', '2592000', 'شهر أشهر شهرا شهور months month'],
  ['time', '31536000', 'سنة سنوات سنين عام أعوام عاما سنة_شمسية سنة_ميلادية سنة_عادية years year'], ['time', '31622400', 'سنة_كبيسة سنوات_كبيسة leap_year'],
  ['time', '315360000', 'عقد عقود decades decade'], ['time', '3153600000', 'قرن قرون centuries century'],
  // twelve and one turns of the moon, on average
  ['time', '30617314.5', 'سنة_قمرية سنوات_قمرية سنة_هجرية سنوات_هجرية عام_هجري lunar_year'], ['time', '2551442.875', 'شهر_قمري أشهر_قمرية شهر_هجري أشهر_هجرية lunar_month'],
  ['data', '1', 'بت بتات bits bit'], ['data', '8', 'بايت بايتات bytes byte'],
  ...([['كيلو', 'kilo', 'kb'], ['ميغا', 'mega', 'mb'], ['غيغا', 'giga', 'gb'], ['تيرا', 'tera', 'tb'], ['بيتا', 'peta', 'pb']] as const).flatMap(([ar, en, short], i): [string, string, string][] => {
    const n = 1024 ** (i + 1), other = ar.replace('غ', 'ج').replace(/غ/g, 'ج'), more = ar.replace(/غ/g, 'ق')
    const forms = (tail: string) => [...new Set([ar, other, more])].flatMap(x => [x + tail, x + '_' + tail]).join(' ')
    return [['data', String(n * 8), `${forms('بايت')} ${i ? [...new Set([ar, other, more])].join(' ') : ''} ${en}bytes ${en}byte ${short}`.replace(/ +/g, ' ')], ['data', String(n), `${forms('بت')} ${en}bits ${en}bit`]]
  }),
  ['length', '1', 'متر أمتار مترا meters meter metres metre m'], ['length', '1/100', 'سنتيمتر سنتيمترات سم سنتي سانتي سنتمتر centimeters centimeter cm'], ['length', '1/1000', 'مليمتر مليمترات ملم ميليمتر mm millimeters'], ['length', '1000', 'كيلومتر كيلومترات كم كيلو_متر kilometers kilometer km'],
  ['length', '0.0254', 'إنش إنشات انش بوصة بوصات inches inch'], ['length', '0.3048', 'قدم أقدام feet foot ft'], ['length', '0.9144', 'ياردة ياردات yards yard'], ['length', '1609.344', 'ميل أميال miles mile'], ['length', '1852', 'ميل_بحري أميال_بحرية nautical_miles nautical_mile'], ['length', '9460730472580800', 'سنة_ضوئية سنوات_ضوئية light_years light_year'],
  ['area', '1', 'متر_مربع أمتار_مربعة م٢ square_meters square_meter sqm'], ['area', '1/10000', 'سنتيمتر_مربع سنتيمترات_مربعة سم_مربع'], ['area', '1000000', 'كيلومتر_مربع كيلومترات_مربعة كم_مربع square_kilometers'], ['area', '1000', 'دونم دونمات dunams dunam'], ['area', '10000', 'هكتار هكتارات hectares hectare'], ['area', '4200.8333333333333333', 'فدان أفدنة فدادين feddan'], ['area', '4046.8564224', 'إيكر acres acre'], ['area', '0.09290304', 'قدم_مربع أقدام_مربعة قدم_مربعة square_feet sqft'],
  ['volume', '1', 'لتر لترات ليتر ليترات liter ls liter litres litre'], ['volume', '1/1000', 'مليلتر مليلترات مل ميليلتر ملل سم_مكعب ml milliliters milliliter'], ['volume', '1/100', 'سنتيلتر cl'], ['volume', '1000', 'متر_مكعب أمتار_مكعبة كوب_مكعب cubic_meters cubic_meter'], ['volume', '3.785411784', 'غالون غالونات جالون جالونات gallons gallon'], ['volume', '158.987294928', 'برميل براميل barrels barrel'],
  ['weight', '1', 'غرام غرامات جرام جرامات غراما غ grams gram g'], ['weight', '1/1000', 'مليغرام مليغرامات ملغ ملغم ميليغرام مليجرام mg milligrams'], ['weight', '1000', 'كيلو كيلوات كيلوغرام كيلوغرامات كيلوجرام كغ كغم kilograms kilogram kilos kilo kg'], ['weight', '1000000', 'طن أطنان tons ton tonnes'],
  ['weight', '28.349523125', 'أونصة أونصات ounces ounce oz'], ['weight', '31.1034768', 'أونصة_ذهب أونصات_ذهب troy_ounce'], ['weight', '453.59237', 'باوند باوندات رطل أرطال pounds pound lb lbs'], ['weight', '1/5', 'قيراط قراريط carats carat'],
  ['speed', '1', 'كيلومتر_بالساعة كم_بالساعة كيلومتر_في_الساعة km/h kmh'], ['count', '1', 'حبة حبات قطعة قطع pieces piece'], ['count', '12', 'دزينة دزينات dozens dozen'],
  ['energy', '1', 'سعرة سعرات سعرة_حرارية سعرات_حرارية كالوري calories'], ['energy', '1/4.184', 'كيلوجول kilojoules kj'],
  ['angle', '1', 'درجة درجات degrees degree'], ['angle', '1/60', 'دقيقة_قوسية'],
  ['power', '1', 'واط وات watts watt'], ['power', '1000', 'كيلوواط كيلو_واط كيلووات kilowatts kw'], ['power', '735.49875', 'حصان أحصنة horsepower hp'],
  ['celsius', '1', 'درجة_مئوية درجات_مئوية مئوية سيلسيوس celsius'], ['fahrenheit', '1', 'درجة_فهرنهايت فهرنهايت fahrenheit'],
]
const spaced = (s: string) => plain(s).replace(/_/g, ' ')
const BY_NAME = new Map<string, Named>()
const FEW = new Map<string, string>()
for (const [kind, size, names] of rows) {
  const list = names.trim().split(' ')
  // the dual: يومين, سنتين, كيلوين
  const arabic = list.filter(n => /[\u0600-\u06ff]/.test(n))
  for (const n of list) if (!BY_NAME.has(spaced(n))) BY_NAME.set(spaced(n), { kind, size, id: list[0] })
  if (arabic[1] && !arabic[0].includes('بايت') && !arabic[0].includes('بت')) FEW.set(spaced(arabic[0]), arabic[1].replace(/_/g, ' '))
}
const PAIRS = new Map(['ثانيتين ثانية', 'دقيقتين دقيقة', 'ساعتين ساعة', 'يومين يوم', 'أسبوعين أسبوع', 'شهرين شهر', 'سنتين سنة', 'عامين عام', 'عقدين عقد', 'قرنين قرن', 'مترين متر', 'كيلومترين كيلومتر', 'ميلين ميل', 'دونمين دونم', 'هكتارين هكتار', 'لترين لتر', 'غالونين غالون', 'برميلين برميل', 'كيلوين كيلو', 'طنين طن', 'غرامين غرام', 'أونصتين أونصة', 'دزينتين دزينة'].map(x => x.split(' ').map(spaced) as [string, string]))

/** Words at the start of `words`, longest first; `two` for a dual. */
export function namedUnit(words: string[]): { unit: Named; used: number; two: boolean } | null {
  for (let n = Math.min(3, words.length); n > 0; n--) {
    const all = words.slice(0, n).map(plain)
    for (const w of [all, all.map(x => x.replace(/^ال/, ''))]) {
      const unit = BY_NAME.get(w.join(' '))
      if (unit) return { unit, used: n, two: false }
    }
    const pair = n === 1 ? PAIRS.get(all[0]) : undefined
    if (pair) return { unit: BY_NAME.get(pair)!, used: 1, two: true }
  }
  return null
}
/** The unit's name behind this number, as it was asked for: 5 أيام, 24 ساعة */
export function nameFor(n: number, asked: string): string {
  const w = plain(asked).replace(/^ال/, '')
  return Number.isInteger(n) && n % 100 >= 3 && n % 100 <= 10 ? FEW.get(w) ?? asked : asked
}
