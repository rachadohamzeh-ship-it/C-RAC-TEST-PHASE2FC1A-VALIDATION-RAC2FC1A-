export type Lang = 'ar' | 'en'
const ar = {
  app: 'سطر', menu: 'القائمة', newNote: 'ملاحظة جديدة', rename: 'إعادة التسمية', settings: 'الإعدادات', search: 'ابحث في كل الملاحظات',
  notes: 'الملاحظات', noResults: 'لا توجد نتائج', delete: 'حذف', edit: 'تعديل', duplicate: 'نسخة مكررة', cancel: 'إلغاء', save: 'حفظ', done: 'تم', add: 'إضافة',
  confirmDelete: 'حذف «{0}»؟ لا يمكن التراجع عن ذلك.', untitled: 'بلا عنوان', name: 'الاسم',
  total: 'المجموع', average: 'المتوسط', count: 'عدد الأسطر المحسوبة', copy: 'نسخ', copied: 'تم النسخ', copyFail: 'تعذّر النسخ', pasteFail: 'المتصفح لا يسمح باللصق من هنا. افتح ABC والصق بضغطة مطوّلة.',
  result: 'نتيجة السطر {0}', exact: 'القيمة الكاملة', exclude: 'استثناء من المجموع', include: 'إعادة إلى المجموع', insertRef: 'إدراج {0}',
  mine: 'أزراري', hide: 'إخفاء اللوحة', show: 'إظهار اللوحة', subtotalWord: 'مجموع فرعي',
  constants: 'الثوابت', actions: 'الإجراءات', constHint: 'قيمة باسم. ‎10Half تعني 10 × 0.5', actHint: 'نص يُكتب في السطر عند الضغط، مثل ‎*2 أو ‎$1', value: 'القيمة', text: 'النص',
  newConst: 'ثابت جديد', newAct: 'إجراء جديد', badName: 'يبدأ الاسم بحرف، ويتكون من أحرف وأرقام ومسافات', badValue: 'أدخل رقمًا صحيحًا أو عشريًا', dupName: 'هذا الاسم مستخدم', needText: 'أدخل النص والاسم',
  calculation: 'الحساب', decimals: 'المنازل العشرية', rounding: 'التقريب', half: 'لأقرب قيمة', down: 'إلى الأدنى (قطع)', up: 'إلى الأعلى', fixed: 'تثبيت عدد المنازل', group: 'فواصل الآلاف',
  appearance: 'المظهر', theme: 'السمة', auto: 'حسب الجهاز', light: 'فاتح', dark: 'داكن', fontSize: 'حجم الخط', small: 'صغير', medium: 'متوسط', large: 'كبير', language: 'اللغة', vibrate: 'الاهتزاز عند الضغط',
  backup: 'النسخ الاحتياطي', backupHint: 'ملاحظاتك محفوظة على هذا الجهاز فقط. احفظ نسخة خارجه من وقت لآخر.', download: 'حفظ في ملف', copyBackup: 'نسخ كنص', restore: 'استعادة من ملف', restoreText: 'استعادة من نص', pasteHere: 'الصق نص النسخة الاحتياطية هنا',
  restored: 'تمت الاستعادة: {0} ملاحظة', badBackup: 'هذا ليس ملف نسخة احتياطية صالحًا', noStorage: 'تعذّر الحفظ على هذا الجهاز. انسخ ملاحظاتك قبل الإغلاق.',
  e_syntax: 'العملية غير مفهومة', e_ref: 'السطر المشار إليه لا يحتوي على نتيجة', e_cycle: 'السطر يعتمد على نفسه', e_math: 'لا يمكن حساب هذه العملية (كالقسمة على صفر)',
  editor: 'محرر العمليات', deletedLine: 'حذف السطر', clear: 'مسح الكل', undo: 'تراجع', redo: 'إعادة', paste: 'لصق', left: 'يسار', backspace: 'حذف', enter: 'سطر جديد', date: 'تاريخ اليوم', space: 'مسافة',
  sample: '89500 // سعر الدولار\n25 * $1\n120 * $1 + 10%\n\nقهوة 4 + 10Half // مثال',
}
const en: typeof ar = {
  app: 'Satr', menu: 'Menu', newNote: 'New note', rename: 'Rename', settings: 'Settings', search: 'Search all notes',
  notes: 'Notes', noResults: 'No results', delete: 'Delete', edit: 'Edit', duplicate: 'Duplicate', cancel: 'Cancel', save: 'Save', done: 'Done', add: 'Add',
  confirmDelete: 'Delete “{0}”? This can’t be undone.', untitled: 'Untitled', name: 'Name',
  total: 'Total', average: 'Average', count: 'Lines counted', copy: 'Copy', copied: 'Copied', copyFail: 'Couldn’t copy', pasteFail: 'The browser doesn’t allow pasting from here. Open ABC and long-press to paste.',
  result: 'Result of line {0}', exact: 'Full value', exclude: 'Leave out of total', include: 'Put back in total', insertRef: 'Insert {0}',
  mine: 'My buttons', hide: 'Hide keypad', show: 'Show keypad', subtotalWord: 'Subtotal',
  constants: 'Constants', actions: 'Actions', constHint: 'A named value. 10Half means 10 × 0.5', actHint: 'Text typed into the line when tapped, such as *2 or $1', value: 'Value', text: 'Text',
  newConst: 'New constant', newAct: 'New action', badName: 'Start the name with a letter, then use letters, digits and spaces', badValue: 'Enter a number', dupName: 'That name is already used', needText: 'Enter a name and text',
  calculation: 'Calculation', decimals: 'Decimal places', rounding: 'Rounding', half: 'To nearest', down: 'Down (cut off)', up: 'Up', fixed: 'Always show all places', group: 'Thousands separators',
  appearance: 'Appearance', theme: 'Theme', auto: 'Same as device', light: 'Light', dark: 'Dark', fontSize: 'Text size', small: 'Small', medium: 'Medium', large: 'Large', language: 'Language', vibrate: 'Vibrate on tap',
  backup: 'Backup', backupHint: 'Your notes are stored on this device only. Save a copy elsewhere from time to time.', download: 'Save to file', copyBackup: 'Copy as text', restore: 'Restore from file', restoreText: 'Restore from text', pasteHere: 'Paste the backup text here',
  restored: 'Restored {0} notes', badBackup: 'This isn’t a valid backup', noStorage: 'Couldn’t save on this device. Copy your notes before closing.',
  e_syntax: 'This sum can’t be read', e_ref: 'The line it refers to has no result', e_cycle: 'This line depends on itself', e_math: 'This can’t be calculated (such as dividing by zero)',
  editor: 'Sums', deletedLine: 'Delete line', clear: 'Clear all', undo: 'Undo', redo: 'Redo', paste: 'Paste', left: 'Left', backspace: 'Delete', enter: 'New line', date: 'Today’s date', space: 'Space',
  sample: '89500 // dollar rate\n25 * $1\n120 * $1 + 10%\n\ncoffee 4 + 10Half // example',
}
export type Key = keyof typeof ar
export function translator(lang: Lang) {
  const d = lang === 'ar' ? ar : en
  return (k: Key, ...args: (string | number)[]) => args.reduce<string>((s, a, i) => s.replace(`{${i}}`, () => String(a)), d[k])
}
