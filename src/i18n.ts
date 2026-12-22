export type Lang = 'ar' | 'en'
const ar = {
  app: 'سطر', menu: 'القائمة', newNote: 'ملاحظة جديدة', rename: 'إعادة التسمية', settings: 'الإعدادات', search: 'ابحث في كل الملاحظات',
  notes: 'الملاحظات', noResults: 'لا توجد نتائج', delete: 'حذف', edit: 'تعديل', duplicate: 'نسخة مكررة', cancel: 'إلغاء', save: 'حفظ', done: 'تم', add: 'إضافة',
  confirmDelete: 'حذف «{0}»؟ لا يمكن التراجع عن ذلك.', untitled: 'بلا عنوان', name: 'الاسم',
  total: 'المجموع', average: 'المتوسط', count: 'عدد الأسطر المحسوبة', copy: 'نسخ', copied: 'تم النسخ', copyFail: 'تعذّر النسخ', pasteFail: 'المتصفح لا يسمح باللصق من هنا. افتح ABC والصق بضغطة مطوّلة.',
  result: 'نتيجة السطر {0}', exact: 'القيمة الكاملة', exclude: 'استثناء من المجموع', include: 'إعادة إلى المجموع', insertRef: 'إدراج {0}',
  mine: 'أزراري', numeric: 'اللوحة الرقمية', math: 'اللوحة الرياضية', units: 'محوّل الوحدات', ext: 'الثوابت والإجراءات', hide: 'إخفاء اللوحة', show: 'إظهار اللوحة', subtotalWord: 'مجموع فرعي',
  constants: 'الثوابت', actions: 'الإجراءات', constHint: 'قيمة باسم. ‎10Half تعني 10 × 0.5', actHint: 'نص يُكتب في السطر عند الضغط، مثل ‎*2 أو ‎$1', value: 'القيمة', text: 'النص',
  newConst: 'ثابت جديد', newAct: 'إجراء جديد', badName: 'يبدأ الاسم بحرف، ويتكون من أحرف وأرقام ومسافات', badValue: 'أدخل رقمًا صحيحًا أو عشريًا', dupName: 'هذا الاسم مستخدم', needText: 'أدخل النص والاسم',
  calculation: 'الحساب', decimals: 'المنازل العشرية', rounding: 'التقريب', half: 'لأقرب قيمة', down: 'إلى الأدنى (قطع)', up: 'إلى الأعلى', even: 'مصرفي (لأقرب زوجي)', angle: 'وحدة الزوايا', rad: 'راديان', deg: 'درجات', align: 'محاذاة النتائج', alignleft: 'يسار', alignright: 'يمين', tax: 'الضريبة', taxRate: 'نسبة الضريبة %', inc: 'مع الضريبة', exc: 'بدون الضريبة', fixed: 'تثبيت عدد المنازل', group: 'فواصل الآلاف',
  appearance: 'المظهر', theme: 'السمة', auto: 'حسب الجهاز', light: 'فاتح', dark: 'داكن', fontSize: 'حجم الخط', small: 'صغير', medium: 'متوسط', large: 'كبير', language: 'اللغة', vibrate: 'الاهتزاز عند الضغط',
  backup: 'النسخ الاحتياطي', backupHint: 'ملاحظاتك محفوظة على هذا الجهاز فقط. احفظ نسخة خارجه من وقت لآخر.', download: 'حفظ في ملف', copyBackup: 'نسخ كنص', restore: 'استعادة من ملف', restoreText: 'استعادة من نص', pasteHere: 'الصق نص النسخة الاحتياطية هنا',
  restored: 'تمت الاستعادة: {0} ملاحظة', badBackup: 'هذا ليس ملف نسخة احتياطية صالحًا', noStorage: 'تعذّر الحفظ على هذا الجهاز. انسخ ملاحظاتك قبل الإغلاق.',
  e_syntax: 'العملية غير مفهومة', e_ref: 'السطر المشار إليه لا يحتوي على نتيجة', e_cycle: 'السطر يعتمد على نفسه', e_math: 'لا يمكن حساب هذه العملية (كالقسمة على صفر)',
  editor: 'محرر العمليات', deletedLine: 'حذف السطر', clear: 'مسح الكل', undo: 'تراجع', redo: 'إعادة', paste: 'لصق', left: 'المؤشر يسارًا', right: 'المؤشر يمينًا', home: 'أول السطر', end: 'آخر السطر', selleft: 'تحديد يسارًا', selright: 'تحديد يمينًا', check: 'مربع اختيار', paren: 'أقواس تلقائية', subtotal: 'مجموع فرعي (ST)', backspace: 'حذف', enter: 'سطر جديد', date: 'التاريخ', space: 'مسافة',
  popup: 'نافذة أرقام للدوال و $', inLine: 'الكتابة في السطر', ok: 'موافق', lineNo: 'رقم السطر', prevMonth: 'الشهر السابق', nextMonth: 'الشهر التالي',
  showKeyboard: 'اضغط هنا لإظهار لوحة مفاتيح الهاتف',
  templates: 'القوالب', template: 'إدراج قالب', newTemplate: 'قالب جديد', fromTemplate: 'من قالب', saveAsTemplate: 'حفظ كقالب', insertHere: 'إدراج في الملاحظة الحالية', templateSaved: 'حُفظ القالب «{0}»', templateHint: 'القالب ملاحظة جاهزة تبدأ منها كل مرة، ويبقى الأصل كما هو. اضغط على قالب لفتح ملاحظة جديدة منه.', templatePick: 'اختر قالبًا لإدراجه في الملاحظة الحالية.', noTemplates: 'لا توجد قوالب بعد. أضف قالبًا هنا، أو احفظ ملاحظة كقالب من قائمة خياراتها.',
  keypads: 'لوحات الأزرار', keypadsHint: 'اللوحات المفعّلة تظهر بالسحب يمينًا ويسارًا.', newPad: 'لوحة جديدة', padName: 'اسم اللوحة', padCopy: '{0} (نسخة)', reset: 'إعادة إلى الأصل', confirmReset: 'إعادة «{0}» إلى أزرارها الأصلية؟', moveUp: 'نقل لأعلى', lastPad: 'أبقِ لوحة واحدة مفعّلة على الأقل',
  editPad: 'تعديل الأزرار', pickKey: 'اختر زرًا من اللوحة، ثم حدّد وظائفه.', swipeUp: 'سحب لأعلى', tap: 'ضغط', swipeDown: 'سحب لأسفل', split: 'أعمدة الأرقام', discard: 'تجاهل التعديلات غير المحفوظة؟', discardYes: 'تجاهل', none: 'بلا وظيفة', custom: 'نص من عندك', use: 'استخدام',
  numbers: 'أرقام', symbols: 'رموز', functions: 'دوال', commands: 'أوامر', length: 'الطول', area: 'المساحة', volume: 'الحجم', weight: 'الوزن', temperature: 'الحرارة', time: 'الوقت', speed: 'السرعة', fuel: 'الوقود', pressure: 'الضغط', energy: 'الطاقة', insertFormula: 'إدراج المعادلة', unit: 'الوحدة', insert: 'إدراج', checkAll: 'إضافة مربعات اختيار', uncheckAll: 'إزالة مربعات الاختيار',
  sample: '@ 89500 ; سعر الدولار\n25 * $1\n120 * $1 + 10%\n\nقهوة: 4 + 10Half',
}
const en: typeof ar = {
  app: 'Satr', menu: 'Menu', newNote: 'New note', rename: 'Rename', settings: 'Settings', search: 'Search all notes',
  notes: 'Notes', noResults: 'No results', delete: 'Delete', edit: 'Edit', duplicate: 'Duplicate', cancel: 'Cancel', save: 'Save', done: 'Done', add: 'Add',
  confirmDelete: 'Delete “{0}”? This can’t be undone.', untitled: 'Untitled', name: 'Name',
  total: 'Total', average: 'Average', count: 'Lines counted', copy: 'Copy', copied: 'Copied', copyFail: 'Couldn’t copy', pasteFail: 'The browser doesn’t allow pasting from here. Open ABC and long-press to paste.',
  result: 'Result of line {0}', exact: 'Full value', exclude: 'Leave out of total', include: 'Put back in total', insertRef: 'Insert {0}',
  mine: 'My buttons', numeric: 'Number keypad', math: 'Maths keypad', units: 'Unit converter', ext: 'Constants and actions', hide: 'Hide keypad', show: 'Show keypad', subtotalWord: 'Subtotal',
  constants: 'Constants', actions: 'Actions', constHint: 'A named value. 10Half means 10 × 0.5', actHint: 'Text typed into the line when tapped, such as *2 or $1', value: 'Value', text: 'Text',
  newConst: 'New constant', newAct: 'New action', badName: 'Start the name with a letter, then use letters, digits and spaces', badValue: 'Enter a number', dupName: 'That name is already used', needText: 'Enter a name and text',
  calculation: 'Calculation', decimals: 'Decimal places', rounding: 'Rounding', half: 'To nearest', down: 'Down (cut off)', up: 'Up', even: 'Bankers (to even)', angle: 'Angles in', rad: 'Radians', deg: 'Degrees', align: 'Align results', alignleft: 'Left', alignright: 'Right', tax: 'Tax', taxRate: 'Tax rate %', inc: 'With tax', exc: 'Without tax', fixed: 'Always show all places', group: 'Thousands separators',
  appearance: 'Appearance', theme: 'Theme', auto: 'Same as device', light: 'Light', dark: 'Dark', fontSize: 'Text size', small: 'Small', medium: 'Medium', large: 'Large', language: 'Language', vibrate: 'Vibrate on tap',
  backup: 'Backup', backupHint: 'Your notes are stored on this device only. Save a copy elsewhere from time to time.', download: 'Save to file', copyBackup: 'Copy as text', restore: 'Restore from file', restoreText: 'Restore from text', pasteHere: 'Paste the backup text here',
  restored: 'Restored {0} notes', badBackup: 'This isn’t a valid backup', noStorage: 'Couldn’t save on this device. Copy your notes before closing.',
  e_syntax: 'This sum can’t be read', e_ref: 'The line it refers to has no result', e_cycle: 'This line depends on itself', e_math: 'This can’t be calculated (such as dividing by zero)',
  editor: 'Sums', deletedLine: 'Delete line', clear: 'Clear all', undo: 'Undo', redo: 'Redo', paste: 'Paste', left: 'Cursor left', right: 'Cursor right', home: 'Start of line', end: 'End of line', selleft: 'Select left', selright: 'Select right', check: 'Checkbox', paren: 'Automatic brackets', subtotal: 'Subtotal (ST)', backspace: 'Delete', enter: 'New line', date: 'Date', space: 'Space',
  popup: 'Number pad for functions and $', inLine: 'Type in the line', ok: 'OK', lineNo: 'Line number', prevMonth: 'Previous month', nextMonth: 'Next month',
  showKeyboard: 'Tap here to show the phone’s keyboard',
  templates: 'Templates', template: 'Insert template', newTemplate: 'New template', fromTemplate: 'From template', saveAsTemplate: 'Save as template', insertHere: 'Insert into current note', templateSaved: 'Saved template “{0}”', templateHint: 'A template is a ready-made note to start from; the original stays as it is. Tap one to open a new note from it.', templatePick: 'Pick a template to insert into the current note.', noTemplates: 'No templates yet. Add one here, or save a note as a template from its options.',
  keypads: 'Keypads', keypadsHint: 'Swipe left or right to move between the keypads that are switched on.', newPad: 'New keypad', padName: 'Keypad name', padCopy: '{0} (copy)', reset: 'Reset to original', confirmReset: 'Reset “{0}” to its original buttons?', moveUp: 'Move up', lastPad: 'Keep at least one keypad on',
  editPad: 'Edit buttons', pickKey: 'Pick a button on the keypad, then set what it does.', swipeUp: 'Swipe up', tap: 'Tap', swipeDown: 'Swipe down', split: 'Number columns', discard: 'Discard unsaved changes?', discardYes: 'Discard', none: 'Nothing', custom: 'Your own text', use: 'Use',
  numbers: 'Numbers', symbols: 'Symbols', functions: 'Functions', commands: 'Commands', length: 'Length', area: 'Area', volume: 'Volume', weight: 'Weight', temperature: 'Temperature', time: 'Time', speed: 'Speed', fuel: 'Fuel', pressure: 'Pressure', energy: 'Energy', insertFormula: 'Insert as formula', unit: 'Unit', insert: 'Insert', checkAll: 'Add checkboxes', uncheckAll: 'Remove checkboxes',
  sample: '@ 89500 ; dollar rate\n25 * $1\n120 * $1 + 10%\n\ncoffee: 4 + 10Half',
}
export type Key = keyof typeof ar
export function translator(lang: Lang) {
  const d = lang === 'ar' ? ar : en
  return (k: Key, ...args: (string | number)[]) => args.reduce<string>((s, a, i) => s.replace(`{${i}}`, () => String(a)), d[k])
}
