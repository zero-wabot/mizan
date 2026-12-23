/**
 * Sample answers used by the demo and the tests.
 * They mirror defects seen in real Arabic model output: script leakage,
 * degeneration loops, register mixing, wrong punctuation, cut-off answers.
 */

export const SAMPLES = [
  {
    id: 'leak',
    label: 'Leaked script + loop',
    note: 'A Chinese word inside an Arabic sentence, ASCII commas, and a sentence the model repeats.',
    text:
      'عشان تعمل ده لازم توقف السيرفر الأول, وبعد كده افتح الترمنال واكتب الأمر npm run build. ' +
      'بعد كده ا重启 الـ node من جديد وشوف اللوج. ' +
      'المشكلة دي بتحصل كتير جدا لما الكاش بيكون قديم. ' +
      'المشكلة دي بتحصل كتير جدا لما الكاش بيكون قديم.',
  },
  {
    id: 'clean',
    label: 'Clean answer',
    note: 'Egyptian Arabic, Arabic punctuation, Latin only where a command needs it.',
    text:
      'أهلاً 👋 عشان تشغّل المشروع على جهازك، اتبع الخطوات دي:\n\n' +
      '1. نزّل الريبو وافتح الفولدر.\n' +
      '2. اكتب `npm install` في الترمنال.\n' +
      '3. بعد كده شغّل `npm run dev`، وهتلاقي الموقع شغال على العنوان http://localhost:3000.\n\n' +
      'لو ظهرلك أي إيرور في الخطوة التانية، ابعتهولي وأنا أظبطه معاك.',
  },
  {
    id: 'mixed',
    label: 'Mixed registers',
    note: 'Egyptian and Gulf markers in the same answer, plus Western digits next to Arabic ones.',
    text:
      'أنا مش فاهم المشكلة بالظبط، بس شلون تبي تحلها؟ وايد ناس بتقع في الحكاية دي. ' +
      'جرب تمسح الكاش الأول، وبعدها شغّل السيرفر تاني. لو المشكلة فضلت، ابعتلي اللوج في ٣ دقايق وانا ارد عليك في 5 دقايق.',
  },
  {
    id: 'truncated',
    label: 'Cut-off answer',
    note: 'The model stopped mid code block, so the fence never closes.',
    text:
      'ده كود بسيط بيقرأ الملف ويطبع عدد السطور:\n\n' +
      '```python\nimport csv\n\nwith open("data.csv") as f:\n    rows = list(csv.reader(f))\n    print(len(rows))\n',
  },
  {
    id: 'english',
    label: 'Barely Arabic',
    note: 'An "Arabic" answer that is mostly English prose.',
    text:
      'Sure! To fix this you need to restart the development server and clear the cache. ' +
      'Run npm run build, then check the logs for errors. If the problem continues, send the output here.',
  },
];

/** Ten short answers in the shape of an eval run, half of them failing. */
export const BATCH_SAMPLE = [
  { label: 'WhatsApp bot', text: 'عشان تربط البوت بواتساب، افتح صفحة الاتصال وامسح الكود بالكاميرا، وبعدها هيظهرلك إن الرقم متوصل.' },
  { label: 'Restart node', text: 'اقفل السيرفر الأول, وبعدين شغّل الـ node تاني. لو المشكلة فضلت, امسح الكاش.' },
  { label: 'CSV in Python', text: 'استخدم pandas: اقرأ الملف بـ read_csv، وبعدها اطبع الأعمدة والصفوف اللي محتاجها.' },
  { label: 'Chinese leak', text: 'اعمل 重启 للسيرفر وبعدها شوف اللوج عشان تعرف السبب.' },
  { label: 'Loop', text: 'ده بيحصل لما الكاش قديم. ده بيحصل لما الكاش قديم. ده بيحصل لما الكاش قديم.' },
  { label: 'Deploy on Render', text: 'اربط الريبو بحساب Render، واختار الخدمة، وحط المتغيرات، وبعدها اعمل ديبلوي.' },
  { label: 'Dialect mix', text: 'شلون تبي نكمل؟ أنا مش عارف، وايد حاجات ناقصة، بس خلاص كمّل وابعتلي.' },
  { label: 'Arabic punctuation', text: 'افتح الصفحة, اضغط على الزرار الأخضر, وبعدها اكتب الاسم واضغط حفظ.' },
  { label: 'Mixed digits', text: 'الخطوة ٣ بتاخد 5 دقايق، وبعدها هتلاقي ٢ رسالة في الصندوق.' },
  { label: 'Truncated', text: 'ده الكود اللي محتاجه:\n\n```js\nconst x = 1;\nconsole.log(x' },
  { label: 'Clean greeting', text: 'أهلاً بيك! ابعتلي السؤال اللي محتاجه وأنا أجاوبك بالتفصيل، ولو محتاج كود هكتبهولك كامل مع الشرح.' },
];
