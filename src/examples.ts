// The page "What can I write?": lines to try, by subject. Their results are worked out by the engine, never written here.
import type { Lang } from './i18n'

/** `lines` can be several lines; "$1" is the first of them. `also`: words to find the group by. */
export interface Examples { title: string; also: string; lines: string[] }

/** `year`: the coming year, so that dates never lie in the past */
export function examples(lang: Lang, year: number): Examples[] {
  return lang === 'ar' ? [
    { title: 'حساب عادي', also: 'جمع طرح ضرب قسمة أقواس كلام', lines: ['25 × 4 + 10', '(120 + 80) ÷ 4', 'قهوة 3.5 + كرواسون 2', 'مئتين وخمسين + 30', 'ثلث 90', 'نصف المئة'] },
    { title: 'النسب والضريبة', also: 'خصم حسم زيادة ربح بالمئة %', lines: ['17% من 370', '200 + 11%', '80 - 25%', 'خصم 20% على 150', '30 كم بالمئة من 120', '50 هي 25% من كم'] },
    { title: 'المال والعملات', also: 'دولار ليرة يورو صرف قرض راتب تقسيط فائدة', lines: ['100 دولار إلى ليرة', '50 يورو إلى دولار', '200 دولار كل شهر على مدى سنتين', 'loan(10000, 5, 24)', 'compound(1000, 5, 3)'] },
    { title: 'الأسعار والكميات', also: 'سوق سوبرماركت خضار كيلو سعر مقارنة الأرخص نسبة وتناسب', lines: ['3 لتر ب 12\n4 لتر ب 15\n5 لتر ب 17.5', '6 × 330 مل ب 4\n2 لتر ب 1.5', '72 حفاضة ب 15 - 10%\n40 حفاضة ب 9', 'كيلو الخس ب2000 نصف كيلو بقديش؟', '3 كيلو ب 6000 كيلو ونصف بكم؟', 'إذا 3 كيلو ب 15 فكم 5 كيلو'] },
    { title: 'كم في كم؟', also: 'تحويل وحدات قياس وزن طول مساحة حجم حرارة بيانات', lines: ['7 أيام كم ساعة؟', 'يومين و3 ساعات كم ساعة', 'كم غرام في الكيلو', 'أونصة الذهب كم غرام', 'الدونم كم متر مربع', 'الميل كم كيلومتر', 'الغيغا كم ميغا', '30 درجة مئوية كم فهرنهايت'] },
    { title: 'التاريخ', also: 'أيام عمل عمر مدة موعد', lines: ['اليوم + 45 يوم', `كم يوم حتى 1/6/${year}`, 'كم يوم بين 3 نيسان و12 حزيران', `1/3/${year} + 5 أيام عمل`, 'عمري 15/3/1990'] },
    { title: 'الوقت', also: 'ساعة دقيقة دوام مدن توقيت', lines: ['كم الساعة في نيويورك؟', '5:00 PM + 2 hours', '1:30 + 0:45'] },
    { title: 'علمية', also: 'جذر أس لوغاريتم زاوية معادلة مثلثات sin', lines: ['√144', '2^10', '5!', 'sin(30)', 'log(1000)', 'x^2 - 5x + 6 = 0', '2x + 3 = 9'] },
    { title: 'ثنائي وست عشري', also: 'binary hexadecimal hex برمجة', lines: ['0xFF', '0b1010', '255 to hex', '10 to binary'] },
    { title: 'أكثر من سطر', also: 'مجموع ثابت مرجع سطر تعليق', lines: ['إيجار 500\nكهرباء 80\n$1 + $2', '@ 89500 ; سعر الدولار\n25 * $1', 'جبنة 7\nخبز 2\nزيت 12\navg($1, $3)', '12 * 30 ; ملاحظة لا تدخل في الحساب'] },
  ] : [
    { title: 'Everyday sums', also: 'add subtract multiply divide words', lines: ['25 × 4 + 10', '(120 + 80) ÷ 4', 'coffee 3.5 + croissant 2', 'half of 80'] },
    { title: 'Percent and tax', also: 'discount increase profit vat %', lines: ['17% of 370', '200 + 11%', '80 - 25%', '50 is 25% of what'] },
    { title: 'Money', also: 'currency dollar euro pound exchange loan interest', lines: ['100 USD to LBP', '50 EUR to USD', 'loan(10000, 5, 24)', 'compound(1000, 5, 3)'] },
    { title: 'Compare prices', also: 'supermarket shopping cheapest cost per kilo litre', lines: ['3 L for 12\n4 L for 15\n5 L for 17.5', '6 x 330 ml for 4\n2 L for 1.5', '72 diapers for 15 - 10%\n40 diapers for 9'] },
    { title: 'How many?', also: 'units convert weight length volume temperature data', lines: ['7 days how many hours', 'how many hours in 7 days', 'how many bits in a byte?', '5 miles how many kilometers', '3 kg how many pounds'] },
    { title: 'Dates', also: 'days business age', lines: ['today + 45 days', 'Days between April 3 and June 12', `1/3/${year} + 5 business days`] },
    { title: 'Time', also: 'clock hours cities zone', lines: ['time in New York', '5:00 PM + 2 hours', '1:30 + 0:45'] },
    { title: 'Scientific', also: 'root power logarithm angle equation trigonometry', lines: ['√144', '2^10', '5!', 'sin(30)', 'log(1000)', 'x^2 - 5x + 6 = 0', '2x + 3 = 9'] },
    { title: 'Binary and hex', also: 'hexadecimal programming base', lines: ['0xFF', '0b1010', '255 to hex', '10 to binary'] },
    { title: 'Several lines', also: 'total constant reference comment average', lines: ['rent 500\npower 80\n$1 + $2', '@ 89500 ; dollar rate\n25 * $1', 'cheese 7\nbread 2\noil 12\navg($1, $3)', '12 * 30 ; a note that is not counted'] },
  ]
}
