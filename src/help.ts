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
  log: ['اللوغاريتم العشري. ‎log(1000) = 3، وبأساس آخر: ‎log(8, 2) = 3', 'Logarithm to base 10. log(1000) = 3; with another base: log(8, 2) = 3'], log2: ['اللوغاريتم للأساس 2. ‎log2(8) = 3', 'Logarithm to base 2. log2(8) = 3'],
  ln: ['اللوغاريتم الطبيعي، للأساس e.', 'Natural logarithm, to base e.'], exp: ['العدد e مرفوعًا إلى x.', 'The number e to the power x.'],
  nPr: ['عدد طرق اختيار y من x مع الترتيب. ‎nPr(5, 2) = 20', 'Ways to pick y out of x, in order. nPr(5, 2) = 20'], nCr: ['عدد طرق اختيار y من x بلا ترتيب. ‎nCr(5, 2) = 10', 'Ways to pick y out of x, in any order. nCr(5, 2) = 10'],
  asinh: ['معكوس الجيب الزائدي.', 'Inverse hyperbolic sine.'], acosh: ['معكوس جيب التمام الزائدي.', 'Inverse hyperbolic cosine.'], atanh: ['معكوس الظل الزائدي.', 'Inverse hyperbolic tangent.'],
  sec: angle('مقلوب جيب التمام', '1 divided by the cosine'), csc: angle('مقلوب الجيب', '1 divided by the sine'), cot: angle('مقلوب الظل', '1 divided by the tangent'),
  deg: ['من راديان إلى درجات. ‎deg(π) = 180', 'Radians to degrees. deg(π) = 180'], rad: ['من درجات إلى راديان. ‎rad(180) = 3.14…', 'Degrees to radians. rad(180) = 3.14…'],
  root: ['الجذر من الدرجة n. ‎root(81, 4) = 3', 'The n-th root. root(81, 4) = 3'],
  gcd: ['القاسم المشترك الأكبر. ‎gcd(12, 18) = 6', 'Greatest common divisor. gcd(12, 18) = 6'], lcm: ['المضاعف المشترك الأصغر. ‎lcm(4, 6) = 12', 'Least common multiple. lcm(4, 6) = 12'],
  median: ['الوسيط: القيمة التي في المنتصف. ‎median($1, $3) للأسطر من 1 إلى 3.', 'The value in the middle. median($1, $3) covers lines 1 to 3.'],
  stdev: ['الانحراف المعياري لعيّنة (n−1). ‎stdev($1, $3) للأسطر من 1 إلى 3.', 'Standard deviation of a sample (n−1). stdev($1, $3) covers lines 1 to 3.'],
  stdevp: ['الانحراف المعياري لكل القيم (n). ‎stdevp($1, $3) للأسطر من 1 إلى 3.', 'Standard deviation of all the values (n). stdevp($1, $3) covers lines 1 to 3.'],
  var: ['التباين لعيّنة (n−1). ‎var($1, $3) للأسطر من 1 إلى 3.', 'Variance of a sample (n−1). var($1, $3) covers lines 1 to 3.'],
  if: ['شرط: ‎if($1 > 1000, $1 - 10%, $1). إذا تحقق فالقيمة الأولى، وإلا فالثانية.', 'A condition: if($1 > 1000, $1 - 10%, $1). The first value if it holds, otherwise the second.'],
  loan: ['القسط الشهري لقرض: المبلغ، الفائدة السنوية، عدد الأشهر. ‎loan(10000, 6%, 24) = 443.21', 'Monthly payment of a loan: amount, yearly interest, months. loan(10000, 6%, 24) = 443.21'],
  compound: ['مبلغ بفائدة مركّبة: المبلغ، الفائدة السنوية، عدد السنوات. ‎compound(1000, 5%, 2) = 1102.5', 'An amount with compound interest: amount, yearly interest, years. compound(1000, 5%, 2) = 1102.5'],
  hex: ['العدد بالنظام الست عشري. ‎hex(255) = 0xFF', 'A whole number in hexadecimal. hex(255) = 0xFF'], bin: ['العدد بالنظام الثنائي. ‎bin(10) = 0b1010', 'A whole number in binary. bin(10) = 0b1010'],
  hours: ['الوقت كعدد ساعات، لحساب الأجر. ‎hours(2:30) * 20 = 50', 'A time as a number of hours, for wages. hours(2:30) * 20 = 50'], time: ['عدد ساعات كوقت. ‎time(2.5) = 2:30', 'A number of hours as a time. time(2.5) = 2:30'],
  lkm_kml: ['تحويل لتر/100 كم إلى كم/لتر، وبالعكس. ‎lkm_kml(8) = 12.5', 'Turns L/100 km into km/L, and back. lkm_kml(8) = 12.5'],
}
export const helpFor = (name: string, lang: Lang): string | undefined => HELP[name]?.[lang === 'ar' ? 0 : 1]
