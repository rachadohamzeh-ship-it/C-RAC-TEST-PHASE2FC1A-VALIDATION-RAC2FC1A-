// "الساعة في باريس": the clock in other cities. The phone knows the time zones and their summer time.
import { plain } from './words'

const CITIES = new Map(([
  ['Asia/Beirut', 'بيروت لبنان طرابلس صيدا beirut lebanon'], ['Asia/Damascus', 'دمشق الشام حلب سوريا damascus aleppo syria'], ['Asia/Amman', 'عمان_الأردن الأردن amman jordan'],
  ['Asia/Jerusalem', 'القدس jerusalem'], ['Asia/Gaza', 'غزة رام_الله فلسطين gaza ramallah palestine'], ['Asia/Baghdad', 'بغداد البصرة أربيل العراق baghdad basra erbil iraq'],
  ['Asia/Riyadh', 'الرياض جدة مكة المدينة_المنورة الدمام السعودية riyadh jeddah mecca saudi_arabia'], ['Asia/Kuwait', 'الكويت kuwait'], ['Asia/Qatar', 'الدوحة قطر doha qatar'],
  ['Asia/Bahrain', 'المنامة البحرين manama bahrain'], ['Asia/Dubai', 'دبي أبو_ظبي أبوظبي الشارقة الإمارات dubai abu_dhabi sharjah uae'], ['Asia/Muscat', 'مسقط سلطنة_عمان muscat oman'], ['Asia/Aden', 'صنعاء عدن اليمن sanaa aden yemen'],
  ['Africa/Cairo', 'القاهرة الإسكندرية الاسكندرية مصر cairo alexandria egypt'], ['Africa/Khartoum', 'الخرطوم السودان khartoum sudan'], ['Africa/Tripoli', 'طرابلس_الغرب بنغازي ليبيا benghazi libya'], ['Africa/Tunis', 'تونس tunis tunisia'],
  ['Africa/Algiers', 'الجزائر وهران algiers algeria'], ['Africa/Casablanca', 'الدار_البيضاء الرباط مراكش المغرب casablanca rabat marrakesh morocco'], ['Africa/Nouakchott', 'نواكشوط موريتانيا nouakchott mauritania'],
  ['Africa/Lagos', 'لاغوس أبوجا نيجيريا lagos abuja nigeria'], ['Africa/Abidjan', 'أبيدجان ساحل_العاج abidjan ivory_coast'], ['Africa/Dakar', 'داكار السنغال dakar senegal'], ['Africa/Accra', 'أكرا غانا accra ghana'], ['Africa/Nairobi', 'نيروبي كينيا nairobi kenya'], ['Africa/Addis_Ababa', 'أديس_أبابا إثيوبيا addis_ababa ethiopia'], ['Africa/Johannesburg', 'جوهانسبرغ كيب_تاون جنوب_أفريقيا johannesburg cape_town south_africa'],
  ['Europe/Istanbul', 'إسطنبول اسطنبول أنقرة تركيا istanbul ankara turkey'], ['Asia/Nicosia', 'نيقوسيا لارنكا ليماسول قبرص nicosia larnaca limassol cyprus'], ['Europe/Athens', 'أثينا اليونان athens greece'], ['Europe/Rome', 'روما ميلانو إيطاليا ايطاليا rome milan italy'],
  ['Europe/Paris', 'باريس مارسيليا ليون فرنسا paris marseille lyon france'], ['Europe/Berlin', 'برلين ميونخ فرانكفورت هامبورغ ألمانيا المانيا berlin munich frankfurt hamburg germany'], ['Europe/London', 'لندن مانشستر بريطانيا إنكلترا انجلترا london manchester uk england'],
  ['Europe/Dublin', 'دبلن إيرلندا dublin ireland'], ['Europe/Madrid', 'مدريد برشلونة إسبانيا اسبانيا madrid barcelona spain'], ['Europe/Lisbon', 'لشبونة البرتغال lisbon portugal'], ['Europe/Brussels', 'بروكسل بلجيكا brussels belgium'], ['Europe/Amsterdam', 'أمستردام هولندا amsterdam netherlands'],
  ['Europe/Zurich', 'زيورخ جنيف سويسرا zurich geneva switzerland'], ['Europe/Vienna', 'فيينا النمسا vienna austria'], ['Europe/Stockholm', 'ستوكهولم السويد stockholm sweden'], ['Europe/Oslo', 'أوسلو النرويج oslo norway'], ['Europe/Copenhagen', 'كوبنهاغن الدنمارك copenhagen denmark'], ['Europe/Helsinki', 'هلسنكي فنلندا helsinki finland'],
  ['Europe/Warsaw', 'وارسو بولندا warsaw poland'], ['Europe/Prague', 'براغ التشيك prague czechia'], ['Europe/Budapest', 'بودابست المجر budapest hungary'], ['Europe/Bucharest', 'بوخارست رومانيا bucharest romania'], ['Europe/Kiev', 'كييف أوكرانيا kyiv kiev ukraine'], ['Europe/Moscow', 'موسكو روسيا moscow russia'],
  ['Asia/Yerevan', 'يريفان أرمينيا yerevan armenia'], ['Asia/Tbilisi', 'تبليسي جورجيا tbilisi'], ['Asia/Baku', 'باكو أذربيجان baku azerbaijan'], ['Asia/Tehran', 'طهران إيران ايران tehran iran'], ['Asia/Kabul', 'كابول أفغانستان kabul afghanistan'], ['Asia/Karachi', 'كراتشي إسلام_آباد باكستان karachi islamabad pakistan'],
  ['Asia/Kolkata', 'دلهي نيودلهي مومباي الهند delhi new_delhi mumbai india'], ['Asia/Dhaka', 'دكا بنغلادش dhaka bangladesh'], ['Asia/Colombo', 'كولومبو سريلانكا colombo sri_lanka'], ['Asia/Bangkok', 'بانكوك تايلاند تايلند bangkok thailand'], ['Asia/Jakarta', 'جاكرتا إندونيسيا jakarta indonesia'], ['Asia/Kuala_Lumpur', 'كوالالمبور ماليزيا kuala_lumpur malaysia'],
  ['Asia/Singapore', 'سنغافورة singapore'], ['Asia/Manila', 'مانيلا الفلبين manila philippines'], ['Asia/Hong_Kong', 'هونغ_كونغ هونكونغ hong_kong'], ['Asia/Shanghai', 'بكين شنغهاي الصين beijing shanghai guangzhou china'], ['Asia/Seoul', 'سيول سيئول كوريا seoul korea'], ['Asia/Tokyo', 'طوكيو اليابان tokyo osaka japan'],
  ['Australia/Sydney', 'سيدني ملبورن أستراليا استراليا sydney melbourne australia'], ['Australia/Perth', 'بيرث perth'], ['Pacific/Auckland', 'أوكلاند نيوزيلندا auckland new_zealand'],
  ['America/New_York', 'نيويورك واشنطن بوسطن ميامي أمريكا أميركا new_york nyc washington boston miami atlanta usa'], ['America/Detroit', 'ديترويت ديربورن detroit dearborn'], ['America/Chicago', 'شيكاغو هيوستن دالاس chicago houston dallas'], ['America/Denver', 'دنفر denver'], ['America/Los_Angeles', 'لوس_أنجلوس لوس_انجلوس سان_فرانسيسكو سياتل لاس_فيغاس los_angeles la san_francisco seattle las_vegas'],
  ['America/Toronto', 'تورونتو مونتريال أوتاوا كندا toronto montreal ottawa canada'], ['America/Halifax', 'هاليفاكس halifax'], ['America/Vancouver', 'فانكوفر vancouver'], ['America/Edmonton', 'كالغاري إدمونتون calgary edmonton'], ['America/Mexico_City', 'مكسيكو المكسيك mexico_city mexico'],
  ['America/Sao_Paulo', 'ساو_باولو ساوباولو ريو البرازيل sao_paulo rio brazil'], ['America/Argentina/Buenos_Aires', 'بوينس_آيرس الأرجنتين buenos_aires argentina'], ['America/Bogota', 'بوغوتا كولومبيا bogota colombia'], ['America/Caracas', 'كاراكاس فنزويلا caracas venezuela'], ['UTC', 'غرينتش غرينيتش utc gmt'],
] as [string, string][]).flatMap(([zone, names]) => names.split(' ').map((n): [string, string] => [plain(n).replace(/_/g, ' '), zone])))
CITIES.set('عمان', 'Asia/Amman')

const CITY = '(?:مدينه |دوله )?((?:[\\p{L}]+ ?){1,3})', IN = '(?:في |ب(?=\\p{L})|in |at )'
const CLOCK = '(?:الساعه |ساعه )?(\\d{1,2})(?::(\\d\\d))? ?(am|pm|صباحا|الصبح|مساء|ظهرا|ليلا|ص|م(?!\\p{L}))?'
const full = (s: string) => new RegExp(`^${s}$`, 'u')
const NOW = full(`(?:(?:كم |قديش |what is |what )?(?:الساعه|الوقت|التوقيت|توقيت|the time|time)(?: is it| الان| هلق| now)? ${IN}?${CITY}(?: ?الان| ?هلق| ?now)?)`)
const THERE = full(`${CLOCK} ${IN}?${CITY}(?:(?<= )(?:الي|=|to|in|يعني) |(?:, ?|(?<= ))(?:كم|قديش|بتكون)(?: الساعه)? )${IN}?${CITY}`)
const HERE = full(`${CLOCK} ${IN}?${CITY}(?:كم|قديش|=)(?: الساعه)?(?: (?:عنا|عندنا|هون|هنا|here))?`)
const APART = full(`(?:كم )?(?:فرق (?:التوقيت|الوقت|الساعات|الساعه)|time difference) (?:بين|between) ${CITY}(?<= )(?:و ?|and )${CITY}`)

const find = (name: string): { zone: string; name: string } | null => {
  const n = plain(name.trim()).trim(), zone = CITIES.get(n) ?? CITIES.get('ال' + n) ?? CITIES.get(n.replace(/^ال/, '')) ?? CITIES.get('ب' + n)
  return zone ? { zone, name: n } : null
}
/** How far the clock there is ahead of UTC at that moment, in ms */
function offset(at: number, zone: string | undefined): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map(x => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000
}
const two = (n: number) => String(n).padStart(2, '0')
const clockOf = (wall: number) => { const x = new Date(wall); return `${two(x.getUTCHours())}:${two(x.getUTCMinutes())} · ${two(x.getUTCDate())}/${two(x.getUTCMonth() + 1)}` }

/** Seconds since midnight there (or between the two clocks), and both clocks with their dates. `live`: changes by the minute. */
export interface CityTime { seconds: number; detail: string[]; live: boolean }
/** Null when the line is not a question about the time somewhere. `clock`: this moment, in ms. */
export function cityTime(line: string, clock: number, home?: string): CityTime | null {
  if (!/\p{L}/u.test(line)) return null
  const s = plain(line).replace(/[?؟!.]+\s*$/, '').replace(/\s+/g, ' ').trim()
  const minute = Math.floor(clock / 6e4) * 6e4, name = (x: string) => line.match(new RegExp(x.split('').join('[\\u064b-\\u0652]*'), 'iu'))?.[0] ?? x
  if (/^(?:(?:كم|قديش) الساعه(?: الان| هلق)?|الساعه (?:الان|هلق)|what time is it(?: now)?)$/.test(s)) {
    const wall = minute + offset(minute, home)
    return { seconds: (wall % 864e5) / 1000, detail: [], live: true }
  }
  let m = NOW.exec(s)
  if (m) {
    const c = find(m[1])
    if (!c) return null
    const wall = minute + offset(minute, c.zone)
    return { seconds: (wall % 864e5) / 1000, detail: [`${name(c.name)}: ${clockOf(wall)}`], live: true }
  }
  if ((m = APART.exec(s))) {
    const a = find(m[1]), b = find(m[2])
    if (!a || !b) return null
    const x = offset(minute, a.zone), y = offset(minute, b.zone)
    return { seconds: Math.abs(x - y) / 1000, detail: [a, b].map((c, i) => `${name(c.name)}: ${clockOf(minute + [x, y][i])}`), live: false }
  }
  const there = THERE.exec(s), here = there ? null : HERE.exec(s)
  m = there ?? here
  if (!m || (!m[2] && !m[3] && !/^(?:ال)?ساعه/.test(s))) return null
  const a = find(m[4]), b = there ? find(there[5]) : { zone: home, name: '' }
  let h = Number(m[1])
  if (!a || !b || h > 23 || Number(m[2] ?? 0) > 59 || (m[3] && (h < 1 || h > 12))) return null
  if (m[3]) h = h % 12 + (/^(?:pm|م|مساء|ظهرا)$/.test(m[3]) || (m[3] === 'ليلا' && h >= 6 && h < 12) ? 12 : 0)
  const day = Math.floor((minute + offset(minute, a.zone)) / 864e5) * 864e5, wall = day + (h * 60 + Number(m[2] ?? 0)) * 6e4
  // twice, because the clocks may change in between
  let at = wall - offset(wall, a.zone)
  at = wall - offset(at, a.zone)
  const to = at + offset(at, b.zone)
  return { seconds: (to % 864e5) / 1000, detail: [`${name(a.name)}: ${clockOf(wall)}`, `${b.name ? name(b.name) : '⌂'}: ${clockOf(to)}`], live: false }
}
