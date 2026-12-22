// One line about each built-in function, for the "?" of the number pad.
import type { Lang } from './i18n'

type Text = [ar: string, en: string]
const digits: Text = ['y عدد المنازل العشرية، ويمكن تركه', 'y is the number of decimal places, and can be left out']
const rounding = (ar: string, en: string): Text => [`${ar}. ${digits[0]}.`, `${en}. ${digits[1]}.`]
const angle = (ar: string, en: string): Text => [`${ar}. وحدة الزاوية من الإعدادات.`, `${en}. The angle unit is in Settings.`]
const HELP: Record<string, Text> = {
  $: ['نتيجة سطر آخر. ‎$2 هي نتيجة السطر 2، وتبقى معه إذا أضفت أسطرًا أو حذفتها.', 'The result of another line. $2 is the result of line 2, and stays with it when lines are added or removed.'],
  sum: ['مجموع القيم. ‎sum($1, $3) تجمع الأسطر من 1 إلى 3.', 'Adds the values. sum($1, $3) adds lines 1 to 3.'],
  avg: ['متوسط القيم. ‎avg($1, $3) متوسط الأسطر من 1 إلى 3.', 'Average of the values. avg($1, $3) covers lines 1 to 3.'],
  min: ['أصغر القيم.', 'The smallest value.'], max: ['أكبر القيم.', 'The largest value.'],
  round: rounding('التقريب إلى أقرب قيمة، والنصف إلى الأعلى', 'Rounds to the nearest value, halves up'), rhup: rounding('التقريب إلى أقرب قيمة، والنصف إلى الأعلى', 'Rounds to the nearest value, halves up'),
  rup: rounding('التقريب بعيدًا عن الصفر', 'Rounds away from zero'), rdown: rounding('قطع الباقي نحو الصفر', 'Cuts off towards zero'),
  ceil: rounding('التقريب إلى الأعلى', 'Rounds up'), floor: rounding('التقريب إلى الأدنى', 'Rounds down'),
  abs: ['القيمة من دون إشارة السالب.', 'The value without its minus sign.'],
  '√': ['الجذر التربيعي. ‎√25 = 5', 'Square root. √25 = 5'], sqrt: ['الجذر التربيعي. ‎√25 = 5', 'Square root. √25 = 5'], cbrt: ['الجذر التكعيبي. ‎cbrt(27) = 3', 'Cube root. cbrt(27) = 3'],
  sin: angle('جيب الزاوية', 'Sine of an angle'), cos: angle('جيب التمام', 'Cosine of an angle'), tan: angle('ظل الزاوية', 'Tangent of an angle'),
  asin: angle('الزاوية التي جيبها x', 'The angle whose sine is x'), acos: angle('الزاوية التي جيب تمامها x', 'The angle whose cosine is x'), atan: angle('الزاوية التي ظلها x', 'The angle whose tangent is x'),
  sinh: ['الجيب الزائدي.', 'Hyperbolic sine.'], cosh: ['جيب التمام الزائدي.', 'Hyperbolic cosine.'], tanh: ['الظل الزائدي.', 'Hyperbolic tangent.'],
  log: ['اللوغاريتم العشري. ‎log(1000) = 3', 'Logarithm to base 10. log(1000) = 3'], log2: ['اللوغاريتم للأساس 2. ‎log2(8) = 3', 'Logarithm to base 2. log2(8) = 3'],
  ln: ['اللوغاريتم الطبيعي، للأساس e.', 'Natural logarithm, to base e.'], exp: ['العدد e مرفوعًا إلى x.', 'The number e to the power x.'],
  nPr: ['عدد طرق اختيار y من x مع الترتيب. ‎nPr(5, 2) = 20', 'Ways to pick y out of x, in order. nPr(5, 2) = 20'], nCr: ['عدد طرق اختيار y من x بلا ترتيب. ‎nCr(5, 2) = 10', 'Ways to pick y out of x, in any order. nCr(5, 2) = 10'],
  lkm_kml: ['تحويل لتر/100 كم إلى كم/لتر، وبالعكس. ‎lkm_kml(8) = 12.5', 'Turns L/100 km into km/L, and back. lkm_kml(8) = 12.5'],
}
export const helpFor = (name: string, lang: Lang): string | undefined => HELP[name]?.[lang === 'ar' ? 0 : 1]
