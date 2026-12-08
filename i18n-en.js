// TeamPulse — English interface (no Google). ۱۴۰۵/۰۹/۱۷
// فقط وقتی زبان برنامه English است بار می‌شود (applyMetaToUI → _tpEnsureChunk('i18n-en.js')).
// روش: متن‌های رابط (فارسی) را با فرهنگ لغت دقیق به انگلیسی برمی‌گرداند؛ متن کاربر (عنوان کار،
// نام مشتری، یادداشت) چون در فرهنگ نیست دست نمی‌خورد. هر رندر تازه با MutationObserver ترجمه می‌شود.
// افزودن ترجمه: یک سطر به TP_EN یا یک الگو به TP_EN_PATTERNS اضافه کن.
(function () {
  'use strict';

  // ── exact strings (UI only) ───────────────────────────────────────────────
  const TP_EN = {
    // navigation
    'داشبورد': 'Dashboard', 'برنامه‌ریزی': 'Planning', 'اهداف': 'Goals', 'عادت‌ها': 'Habits',
    'فهرست کارها': 'Task list', 'مرکز دانش': 'Knowledge base', 'امور مشتریان': 'Clients',
    'تامین‌کنندگان': 'Suppliers', 'حساب مشتریان': 'Client accounts', 'حساب پرسنل و اعضا': 'Staff & members',
    'مدیریت مالی': 'Finance', 'تراکنش‌های مالی': 'Transactions', 'سیستم': 'System', 'کیف پول': 'Wallet',
    'تنظیمات': 'Settings', 'راهنمای نرم‌افزار': 'Help', 'پنل مدیریت': 'Admin panel', 'پشتیبان': 'Backup',
    'درون‌ریزی اطلاعات': 'Import data', 'ورود': 'Sign in', 'ثبت‌نام رایگان': 'Sign up free', 'خروج': 'Sign out',
    'کارها': 'Tasks', 'بیشتر': 'More', 'بستن منو': 'Close menu', 'جست‌وجو': 'Search', 'جست‌وجوی سریع': 'Quick search',
    'حساب کاربری': 'Account', 'خروج از حساب': 'Sign out', 'ناوبری اصلی': 'Main navigation',
    'بیشتر — منوی کناری': 'More — side menu', 'در حال مشاهده حساب': 'Viewing the account of', 'هستید': '',
    'بازگشت به حساب ادمین': 'Back to admin account', 'لیست مشتریان': 'Client list', 'بایگانی': 'Archive',
    // dashboard
    'جلسات برگزارشده امروز': 'Sessions held today', 'کار انجام‌شده امروز': 'Tasks done today',
    'عادت انجام‌شده امروز': 'Habits done today', 'یادآوری پرداخت': 'Payment reminders', 'جلسات امروز': "Today's sessions",
    'کارهای امروز با مشتری‌ها': "Today's client tasks", 'معوق': 'Overdue', 'همه عادت‌ها': 'All habits',
    'کار ۱-۳-۵': '1-3-5 tasks', 'کارهای من': 'My tasks', 'کارهای پرسنل': 'Staff tasks', 'رفتن به فهرست کارها': 'Go to task list',
    'اهداف مهم': 'Key goals', 'همه اهداف': 'All goals', 'همه یادآوری‌ها': 'All reminders',
    'گزارش مالی و دسترسی سریع': 'Finance & shortcuts', 'مدیریت مالی کامل': 'Full finance', 'دریافتی امروز (تومان)': 'Received today (Toman)',
    'درآمد این ماه (تومان)': 'Income this month (Toman)', 'فروش جدید': 'New sale', 'دریافت جدید': 'New payment',
    'یادآوری جدید': 'New reminder', 'خلاصه حساب‌ها': 'Accounts summary', 'ثبت هزینه جدید': 'New expense', 'ثبت حقوق جدید': 'New salary',
    'ایجاد مورد جدید': 'Create new', 'کار': 'Task', 'یک کار با تاریخ، اولویت و یادآوری': 'A task with date, priority and reminder',
    'هدف': 'Goal', 'هدف بلندمدت با مراحل و پیشرفت': 'Long-term goal with steps and progress', 'عادت': 'Habit',
    'عادت روزانه با streak و آمار': 'Daily habit with streak and stats', 'خلاصه امروز': "Today's summary",
    'رفتن به جلسات امروز': "Go to today's sessions", 'رفتن به عادت‌ها': 'Go to habits', 'رفتن به یادآوری‌ها': 'Go to reminders',
    'رفتن به امور مشتریان / جلسات': 'Go to clients / sessions', 'ویرایش جلسه': 'Edit session', 'انتخاب نمای کارها': 'Choose task view',
    'خلاصه مالی': 'Finance summary', '+ ثبت جلسه جدید': '+ New session', 'در مدار درست بمون': 'Stay on track',
    // task list
    'کار جدید اضافه کن': 'Add a new task', 'همه': 'All', 'کاری': 'Work', 'مشتریان': 'Clients', 'روتین': 'Routine',
    'شخصی': 'Personal', 'عقب‌افتاده': 'Overdue', 'من': 'Me', 'تعیین تکلیف': 'Assign', 'امروز': 'Today', 'دیروز': 'Yesterday',
    'فردا': 'Tomorrow', 'این هفته': 'This week', 'انجام شد': 'done', 'گذشته': 'Past', 'الان': 'Now', 'بعدی': 'Next',
    'ریزکار جدید': 'New subtask', 'ریزکار جدید...': 'New subtask…', 'دعوت همکار': 'Invite a colleague',
    'حذف شماره اولویت': 'Remove priority number', 'ببر به فردا': 'Move to tomorrow', 'ببر به امروز': 'Move to today',
    'رد کردن این نوبت': 'Skip this occurrence', 'حذف': 'Delete', 'شماره اولویت بده': 'Set priority number',
    'دریافت کارهای بیشتر از سرور': 'Load more tasks from server', 'بایگانی کارها': 'Task archive',
    'باز کردن تقویم ماه و سال': 'Open month & year calendar', 'هفته قبل': 'Previous week', 'هفته بعد': 'Next week',
    'فیلتر دسته‌بندی': 'Category filter', 'عملیات کار': 'Task actions', 'افزودن': 'Add',
    'اتوماسیون: سررسید نزدیک پکیج': 'Automation: package due soon', 'بدون تاریخ': 'No date',
    'نوتیفیکیشن این لپ‌تاپ مسدود شده': 'Notifications are blocked on this laptop', 'بعداً': 'Later',
    'از قفل کنار آدرس مرورگر، Notifications را روی Allow بگذار. فعال بودن روی موبایل برای این دستگاه کافی نیست.':
      'Click the lock next to the address bar and set Notifications to Allow. Enabling it on your phone does not cover this device.',
    'کار جدید': 'New task', 'ویرایش کار': 'Edit task', 'عنوان کار': 'Task title', 'تاریخ': 'Date', 'ساعت': 'Time',
    'مدت': 'Duration', 'اولویت': 'Priority', 'دسته‌بندی': 'Category', 'یادآوری': 'Reminder', 'تکرار': 'Repeat',
    'بدون تکرار': 'No repeat', 'روزانه': 'Daily', 'هفتگی': 'Weekly', 'ماهانه': 'Monthly', 'سالانه': 'Yearly',
    'هر دو روز': 'Every 2 days', 'روزهای خاص هفته': 'Specific weekdays', 'یادداشت': 'Note', 'مسئول': 'Assignee',
    'فوری': 'Urgent', 'بالا': 'High', 'متوسط': 'Medium', 'پایین': 'Low', 'گوگل کلندر': 'Google Calendar',
    'ثبت در Google Calendar صاحب حساب': "Add to the account owner's Google Calendar",
    // common buttons
    'ذخیره': 'Save', 'انصراف': 'Cancel', 'بستن': 'Close', 'ویرایش': 'Edit', 'تأیید': 'Confirm', 'بله': 'Yes', 'خیر': 'No',
    'کپی لینک': 'Copy link', 'گزینه‌ها': 'Options', 'گزینه‌های بیشتر': 'More options', 'جستجو': 'Search', 'بازگشت': 'Back',
    'ادامه': 'Continue', 'ارسال': 'Send', 'تکمیل': 'Complete', 'بعدی ›': 'Next ›', 'قبلی': 'Previous',
    // clients board
    'ثبت جلسه': 'New session', '+ ثبت جلسه': '+ New session', '+ جلسه': '+ Session', 'پرونده‌ها': 'Files',
    'اقدام‌باز': 'Open action', 'موعدگذشته': 'Past due', 'بی‌جلسهٔ‌ماه': 'No session this month', 'نوبت ها': 'Appointments',
    'ثبت نوبت': 'New appointment', '+ ثبت نوبت': '+ New appointment', '+ نوبت': '+ Appointment', 'افزودن مشتری': 'Add client',
    '+ افزودن مشتری': '+ Add client', 'هنوز نوبتی ثبت نشده': 'No appointments yet', 'جستجوی مشتری...': 'Search clients…',
    'موضوعات مهم': 'Key topics', 'رویدادهای مهم': 'Key events', 'خلاصه کل جلسات': 'All sessions summary',
    'ارزیابی عملکرد': 'Performance review', 'نکات مهم و کلیدی': 'Key notes', 'همه ستون‌ها': 'All columns',
    'فیلتر بورد جلسات': 'Session board filter', 'تعداد جلسات': 'Session count', 'مشاهده اقدامات باز': 'View open actions',
    'افزودن یادداشت پین': 'Add pinned note', 'افزودن پین': 'Add pin', 'عنوان ندارد؛ خط اول یادداشت': 'Untitled; first line of the note',
    'انجام شد — در فهرست کارها هم تیک می‌خورد': 'Done — also ticked in the task list',
    'حداقل یک اقدام باز تا جلسه بعد': 'At least one open action until the next session',
    'اقدام باز با موعد قبل از امروز': 'Open action due before today',
    'امروز با این مشتری کار داری؛ برای همین اول بُرد آمده': 'You have a task with this client today, so it is first on the board',
    'مشتری‌هایی که امروز (یا عقب‌افتاده) کاری در فهرست کارها دارند': 'Clients with a task today (or overdue) in the task list',
    // goals & habits
    'هدف جدید اضافه کن': 'Add a new goal', 'گزارش': 'Report', '+ جدید': '+ New', 'کل اهداف': 'All goals',
    'در حال انجام': 'In progress', 'تکمیل‌شده': 'Completed', 'تکمیل شده': 'Completed', 'میانگین پیشرفت': 'Average progress',
    'دستاوردها': 'Achievements', '+ افزودن دستاورد': '+ Add achievement', 'لیست اهداف': 'Goal list', 'نمای کامل': 'Full view',
    'اهداف فصلی': 'Quarterly goals', 'اهداف ماهانه': 'Monthly goals', 'اهداف هفتگی': 'Weekly goals', 'اهداف سالانه': 'Yearly goals',
    'فصلی': 'Quarterly', 'در جریان': 'Ongoing', 'پیشرفت': 'Progress', 'گزارش مسیر': 'Path report', 'آسان': 'Easy', 'سخت': 'Hard',
    'سلامت عالی': 'Great health', 'سلامت متوسط': 'Fair health', 'سلامت در خطر': 'At risk',
    'امروز فقط برای این هدف یک قدم بردار': 'Take one step toward this goal today', 'برای دیدن بقیه، افقی بکشید': 'Swipe sideways to see more',
    'درآمد و کسب‌وکار': 'Income & business', 'یادگیری': 'Learning', 'سبک زندگی': 'Lifestyle', 'مالی': 'Finance', 'سلامتی': 'Health',
    'تغییر نما': 'Change view', 'برگرداندن به اهداف فعال': 'Back to active goals', 'پین کردن در بالای صفحه': 'Pin to top',
    'پین کردن': 'Pin', 'ثبت گام امروز یا دستاورد': "Log today's step or an achievement",
    'عادت جدید اضافه کن': 'Add a new habit', 'عادت فعال': 'Active habits', 'بهترین استمرار': 'Best streak',
    'موفقیت این ماه': 'Success this month', 'لیست عادت‌ها': 'Habit list', 'استمرار': 'Streak', 'انجام نشده': 'Not done',
    'روز استمرار': 'day streak', 'رکورد': 'Record', 'برای ثبت انجام امروز بزن': "Tap to log today",
    'از تاریخ شروع تا امروز را بزن تا انجام عادت ثبت شود': 'Tap any day from the start date to today to log the habit',
    'داری خوب پیش می‌ری، ادامه بده.': 'You are doing well, keep going.',
    'استمرارت قطع شد، ولی مهم نیست. از امروز دوباره شروع کن.': 'Your streak broke, that is fine. Start again today.',
    // settings
    'راه‌اندازی اولیه': 'Getting started', 'نام برنامه را تنظیم کن': 'Set the app name', 'اولین خدمت را بساز': 'Create your first service',
    'نوع تقویم را انتخاب کن': 'Choose the calendar type', 'نوتیفیکیشن را فعال کن': 'Turn on notifications', 'اولین پشتیبان را بگیر': 'Make your first backup',
    'حساب': 'Account', 'کسب‌وکار': 'Business', 'اتصال‌ها': 'Connections', 'شخصی‌سازی': 'Personalize', 'هم‌تیمی‌ها': 'Teammates',
    'داده و پشتیبان': 'Data & backup', 'امنیت حساب و رمز عبور': 'Account security & password', 'حساب واردشده:': 'Signed in as:',
    'رمز عبور فعلی': 'Current password', 'رمز عبور جدید': 'New password', 'تکرار رمز عبور جدید': 'Repeat new password',
    'تغییر رمز عبور': 'Change password', 'شماره تماس و تکمیل حساب': 'Phone number & profile', 'حساب کامل است': 'Profile complete',
    'ایمیل حساب': 'Account email', 'شماره تماس': 'Phone number', '— تأیید شده': '— verified', 'حساب گوگل': 'Google account',
    'وصل است': 'Connected', 'تغییر شماره تماس': 'Change phone number', 'شماره تماس جدید': 'New phone number', 'رمز فعلی': 'Current password',
    'ارسال کد تأیید به این شماره': 'Send a verification code to this number', 'تأیید و ذخیره شماره': 'Verify and save number',
    'برچسب‌های برنامه': 'App labels', 'نام برنامه': 'App name', 'ذخیره برچسب‌ها': 'Save labels', 'بخش‌های اختیاری': 'Optional sections',
    'ذخیره بخش‌ها': 'Save sections', 'خدمات قابل ارائه': 'Services', 'اتوماسیون ساده': 'Simple automation', 'ذخیره اتوماسیون': 'Save automation',
    'منطقه زمانی و تقویم': 'Time zone & calendar', 'منطقه زمانی': 'Time zone', 'نوع تقویم': 'Calendar type', 'شمسی (جلالی)': 'Persian (Jalali)',
    'میلادی': 'Gregorian', 'شمسی': 'Persian', 'زبان برنامه': 'App language', 'فارسی': 'Persian', 'زبان نمایش اعداد': 'Number language',
    'فارسی (۱۲۳)': 'Persian (۱۲۳)', 'انگلیسی (123)': 'English (123)', 'منطقه جغرافیایی (شهر)': 'Location (city)',
    'ذخیره تنظیمات منطقه': 'Save region settings', 'دسته‌های مناسبت‌های تقویم': 'Calendar occasion categories',
    'تعطیلات رسمی ایران': 'Iran public holidays', 'مناسبت‌های ملی': 'National occasions', 'مناسبت‌های مذهبی قمری': 'Lunar religious occasions',
    'مناسبت‌های جهانی': 'International days', 'مناسبت‌های شخصی': 'Personal occasions', 'تولد مخاطبین و اشخاص': 'Contact birthdays',
    'سالگردها': 'Anniversaries', 'فرم‌های کار': 'Task forms', 'مدیریت فرم‌ها': 'Manage forms', 'اتصال به Google Calendar': 'Google Calendar',
    'اتصال با گوگل': 'Connect Google', 'اتصال به Google Drive': 'Google Drive', 'قطع Drive': 'Disconnect Drive', 'ارسال الان': 'Upload now',
    'قطع Google Calendar': 'Disconnect Google Calendar', 'قطع اتصال': 'Disconnect', 'باز کردن پوشه در Google Drive': 'Open folder in Google Drive',
    'دعوت هم‌تیمی با ایمیل': 'Invite a teammate by email', 'اعضای دعوت‌شده': 'Invited members', 'ساخت و کپی لینک دعوت': 'Create and copy invite link',
    'درباره و پشتیبان‌گیری': 'About & backup', 'آخرین بکاپ دستی': 'Last manual backup', 'آخرین بازیابی': 'Last restore', 'هنوز گرفته نشده': 'Not yet',
    'حجم فایل داده': 'Data file size', 'فضای فایل‌ها': 'File storage', 'گرفتن پشتیبان دستی (ذخیره فایل)': 'Manual backup (save file)',
    'وارد کردن فایل پشتیبان': 'Import backup file', 'بازگشت به نسخه‌های قبلی': 'Restore an earlier version', 'بازگشت به نسخه انتخاب‌شده': 'Restore selected version',
    'منطقه خطرناک': 'Danger zone', 'پاک کردن کل داده‌های حساب': 'Delete all account data', 'ظاهر': 'Appearance', 'حالت تیره': 'Dark mode',
    'نوار پایین گوشی': 'Phone bottom bar', 'بازگشت به پیش‌فرض': 'Reset to default', 'نوتیفیکیشن‌های یادآور': 'Reminder notifications',
    'فعال‌سازی نوتیفیکیشن روی این دستگاه': 'Turn on notifications on this device', 'ثبت مجدد این دستگاه': 'Re-register this device',
    'ارسال اعلان آزمایشی': 'Send a test notification', 'غیرفعال کردن نوتیفیکیشن': 'Turn off notifications',
    'ورودی صوتی (Voice to Text)': 'Voice input (Voice to Text)', 'زبان تشخیص گفتار': 'Speech recognition language', 'تشخیص خودکار': 'Automatic',
    'نمایش رمز عبور': 'Show password', 'حداقل ۸ کاراکتر': 'At least 8 characters', 'کد ۵ رقمی': '5-digit code', 'توضیح': 'Info',
    'بکش تا جابجا کنی': 'Drag to reorder', 'نقش دسترسی': 'Access role', 'بخش‌های اصلی': 'Main sections', 'فعال کردن همه': 'Enable all',
    'غیرفعال کردن همه': 'Disable all', 'انتخاب همه بخش‌ها': 'Select all sections', 'پاک کردن انتخاب‌ها': 'Clear selection',
    'رکورد پرسنل': 'Staff record', '— پرسنل جدید —': '— New staff member —', 'نام پرسنل جدید': 'New staff name', 'ایمیل هم‌تیمی': 'Teammate email',
    'سفارشی — انتخاب دستی': 'Custom — choose manually', 'مجوزهای دقیق فهرست کارها': 'Detailed task permissions',
    // toasts / misc
    'ترجمه خودکار در دسترس نیست؛ اتصال یا دسترسی به Google Translate را بررسی کن': 'Automatic translation is unavailable',
    'تنظیمات منطقه ذخیره شد ✓': 'Region settings saved ✓', 'کار روی دستگاه ذخیره شد ✓': 'Task saved on this device ✓',
    'مدیریت مشتریان': 'Client management', 'مدیریت شاگردان': 'Student management',
  };

  // entity words the owner can rename (defaults only)
  const ENTITY = {
    'شاگرد': 'student', 'شاگردان': 'students', 'مشتری': 'client', 'مشتریان': 'clients', 'جلسه': 'session', 'جلسات': 'sessions',
    'مراجعه': 'visit', 'مراجعه‌ها': 'visits', 'کار': 'task', 'عادت': 'habit', 'هدف': 'goal', 'کار مرتبط': 'linked task',
    'عادت مرتبط': 'linked habit', 'بخش': 'part', 'روز': 'day', 'نسخه': 'version', 'فرم': 'form', 'مورد': 'item', 'اقدام باز': 'open action',
  };
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const ent = w => ENTITY[w] || null;

  const G_MONTHS = { 'ژانویه': 'January', 'فوریه': 'February', 'مارس': 'March', 'آوریل': 'April', 'مه': 'May', 'می': 'May', 'ژوئن': 'June',
    'ژوئیه': 'July', 'جولای': 'July', 'اوت': 'August', 'آگوست': 'August', 'سپتامبر': 'September', 'اکتبر': 'October', 'نوامبر': 'November', 'دسامبر': 'December' };
  const J_MONTHS = { 'فروردین': 'Farvardin', 'اردیبهشت': 'Ordibehesht', 'خرداد': 'Khordad', 'تیر': 'Tir', 'مرداد': 'Mordad', 'شهریور': 'Shahrivar',
    'مهر': 'Mehr', 'آبان': 'Aban', 'آذر': 'Azar', 'دی': 'Dey', 'بهمن': 'Bahman', 'اسفند': 'Esfand' };
  const MONTH = Object.assign({}, J_MONTHS, G_MONTHS);
  const WEEKDAY = { 'شنبه': 'Saturday', 'یکشنبه': 'Sunday', 'دوشنبه': 'Monday', 'سه‌شنبه': 'Tuesday', 'چهارشنبه': 'Wednesday', 'پنجشنبه': 'Thursday', 'جمعه': 'Friday' };
  const WD_SHORT = { 'ش': 'Sa', 'ی': 'Su', 'د': 'Mo', 'س': 'Tu', 'چ': 'We', 'پ': 'Th', 'ج': 'Fr' };
  Object.keys(WEEKDAY).forEach(k => { TP_EN[k] = WEEKDAY[k]; });
  const N = '([0-9۰-۹٬,./:٫]+)';
  const MRX = '(' + Object.keys(MONTH).sort((a, b) => b.length - a.length).join('|') + ')';
  const WRX = '(' + Object.keys(WEEKDAY).sort((a, b) => b.length - a.length).join('|') + ')';

  // ── templated strings ─────────────────────────────────────────────────────
  const TP_EN_PATTERNS = [
    [new RegExp('^' + N + ' از ' + N + '$'), (m, a, b) => `${a} of ${b}`],
    [new RegExp('^' + N + ' از ' + N + ' انجام شد$'), (m, a, b) => `${a} of ${b} done`],
    [new RegExp('^' + N + ' ' + MRX + ' ' + N + '$'), (m, d, mo, y) => `${d} ${MONTH[mo]} ${y}`],
    [new RegExp('^' + MRX + ' ' + N + '$'), (m, mo, y) => `${MONTH[mo]} ${y}`],
    [new RegExp('^' + MRX + ' – ' + MRX + ' ' + N + '$'), (m, a, b, y) => `${MONTH[a]} – ${MONTH[b]} ${y}`],
    [new RegExp('^' + WRX + ' ' + N + '$'), (m, w, d) => `${WEEKDAY[w]} ${d}`],
    [new RegExp('^\\(' + WRX + '\\)$'), (m, w) => `(${WEEKDAY[w]})`],
    [new RegExp('^امروز، ' + N + '$'), (m, d) => `Today, ${d}`],
    [new RegExp('^امروز · ' + N + '$'), (m, t) => `Today · ${t}`],
    [/^سلام (.+)$/, (m, n) => `Hello ${n}`],
    [new RegExp('^' + N + ' روز پیش$'), (m, n) => `${n} days ago`],
    [new RegExp('^' + N + ' روز مانده$'), (m, n) => `${n} days left`],
    [new RegExp('^' + N + ' روز گذشت$'), (m, n) => `${n} days passed`],
    [new RegExp('^' + N + ' ماه و ' + N + ' روز مانده$'), (m, a, b) => `${a} months ${b} days left`],
    [new RegExp('^' + N + ' روز$'), (m, n) => `${n} days`],
    [new RegExp('^آخرین انجام: (.+)$'), (m, x) => `Last done: ${tr(x) || x}`],
    [new RegExp('^شروع:? ' + N + '$'), (m, d) => `Start ${d}`],
    [new RegExp('^اولویت ' + N + ' امروز$'), (m, n) => `Today's priority ${n}`],
    [new RegExp('^کارها \\(' + N + ' معوق\\)$'), (m, n) => `Tasks (${n} overdue)`],
    [new RegExp('^کارهای پرسنل \\(' + N + '\\)$'), (m, n) => `Staff tasks (${n})`],
    [new RegExp('^عادت‌های امروز \\(' + N + ' از ' + N + '\\)$'), (m, a, b) => `Today's habits (${a} of ${b})`],
    [new RegExp('^یادآوری پرداخت \\(' + N + '\\)$'), (m, n) => `Payment reminders (${n})`],
    [new RegExp('^\\+' + N + ' کار دیگر در امور مشتریان$'), (m, n) => `+${n} more client tasks`],
    [new RegExp('^\\+' + N + ' (.+) دیگر$'), (m, n, w) => ent(w) ? `+${n} more ${ent(w)}s` : null],
    [new RegExp('^\\+' + N + ' بیشتر$'), (m, n) => `+${n} more`],
    [new RegExp('^' + N + ' (.+)$'), (m, n, w) => ent(w) ? `${n} ${ent(w)}${/^[1۱]$/.test(n) ? '' : 's'}` : null],
    [new RegExp('^(همه|انجام‌شده|انجام‌نشده|آرشیو) \\(' + N + '\\)$'), (m, w, n) => `${({ 'همه': 'All', 'انجام‌شده': 'Done', 'انجام‌نشده': 'Not done', 'آرشیو': 'Archive' })[w]} (${n})`],
    [new RegExp('^موفقیت این ماه ' + N + '$'), (m, p) => `Success this month ${p}`],
    [new RegExp('^هنوز (?:زمانش )?نرسیده \\((.+)\\)$'), (m, t) => `Not yet (${t})`],
    [new RegExp('^' + N + ' · ' + N + ' کار$'), (m, d, n) => `${d} · ${n} tasks`],
    [new RegExp('^عقب‌افتاده از ' + N + '$'), (m, d) => `Overdue since ${d}`],
    [new RegExp('^' + N + ' دستاورد در سال ' + N + '$'), (m, n, y) => `${n} achievements in ${y}`],
    [/^مدیریت (.+)$/, (m, w) => ent(w) ? `${cap(ent(w))} management` : null],
    [/^\+ افزودن (.+)$/, (m, w) => ent(w) ? `+ Add ${ent(w)}` : null],
    [/^جستجوی (.+)\.\.\.$/, (m, w) => ent(w) ? `Search ${ent(w)}s…` : null],
    [/^لیست (.+)$/, (m, w) => ent(w) ? `${cap(ent(w))} list` : null],
    [/^تکمیل کار (.+)$/, (m, x) => `Complete task ${x}`],
    [/^ثبت انجام عادت (.+)$/, (m, x) => `Log habit ${x}`],
    [/^باز کردن جلسه (.+)$/, (m, x) => `Open session ${x}`],
    [/^ویرایش جلسه (.+)$/, (m, x) => `Edit session ${x}`],
    [/^رفتن به ستون (.+) در امور مشتریان$/, (m, x) => `Go to ${x} on the clients board`],
    [/^گزینه‌های بیشتر برای (.+)$/, (m, x) => `More options for ${x}`],
    [/^کارهای عقب‌افتاده‌ی (.+)$/, (m, x) => `Overdue tasks of ${x}`],
    [/^"?انجام شد: (.+?)"?$/, (m, x) => `Done: ${x}`],
    [/^افزودن کار به (.+)$/, (m, x) => `Add task to ${tr(x) || x}`],
    [new RegExp('^(.+) — برای ثبت یا لغو بزن$'), (m, d) => `${d.replace('(امروز)', '(today)')} — tap to log or undo`],
    [/^متصل به: (.+)$/, (m, x) => `Connected to: ${x}`],
    [new RegExp('^متصل نشده — ساعت ' + N + '$'), (m, t) => `Not connected — ${t}`],
    [/^در Google Calendar ثبت شد ✓ \((.+)\)$/, (m, x) => `Added to Google Calendar ✓ (${x})`],
  ];

  const HAS_FA = /[؀-ۿ]/;
  const cache = new Map();

  // در رابط انگلیسی ارقام لاتین (۱۲۳ → 123)
  const latin = s => String(s).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٬/g, ',').replace(/٫/g, '.');
  const FA_LETTER = /[\u0621-\u064A\u067E\u0686\u0698\u06A9\u06AF\u06CC\u0622]/;

  function trCore(s) {
    if (Object.prototype.hasOwnProperty.call(TP_EN, s)) return TP_EN[s];
    for (const [re, fn] of TP_EN_PATTERNS) {
      const m = s.match(re);
      if (m) { const out = fn(...m); if (out != null) return out; }
    }
    return null;
  }

  // translate one string; null = leave untouched
  function tr(raw) {
    if (!raw || !HAS_FA.test(raw)) return null;
    if (cache.has(raw)) return cache.get(raw);
    const lead = raw.match(/^[\s‌]*/)[0];
    const trail = raw.match(/[\s‌]*$/)[0];
    const s = raw.trim().replace(/\s+/g, ' ');
    if (!FA_LETTER.test(s)) { const l = latin(raw); cache.set(raw, l); return l; } // فقط عدد و تاریخ
    let out = trCore(s);
    if (out == null) {
      // emoji / symbol prefix or suffix: «🗑 حذف»، «ویتامین 🔥»، «· در مدار درست بمون»
      const m = s.match(/^([^\p{L}\p{N}"(]*)(.*?)([^\p{L}\p{N})"…]*)$/u);
      if (m && (m[1] || m[3]) && m[2]) {
        const core = trCore(m[2]);
        if (core != null) out = m[1] + core + m[3];
      }
    }
    if (out == null && s.includes(' · ')) {
      // «۱۴۰۵/۰۹/۱۷ · ۰ از ۶ انجام شد» — هر تکه جدا
      const parts = s.split(' · ');
      let any = false;
      const done = parts.map(p => { if (!HAS_FA.test(p)) return p; const t = tr(p); if (t != null) { any = true; return t; } return p; });
      if (any) out = done.join(' · ');
    }
    const res = out == null ? null : lead + latin(out) + trail;
    if (cache.size > 5000) cache.clear();
    cache.set(raw, res);
    return res;
  }

  const SKIP = 'script,style,textarea,input,select option[data-user],[contenteditable="true"],[data-no-i18n],.goog-te-combo,.skiptranslate';
  const ATTRS = ['placeholder', 'title', 'aria-label'];

  function trTextNode(n) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    const v = n.nodeValue;
    if (!v || !HAS_FA.test(v)) return;
    let t = null;
    if (p.classList && /(^|\s)tp-wk-wd(\s|$)|-wd(\s|$)/.test(p.className) && WD_SHORT[v.trim()]) t = WD_SHORT[v.trim()];
    else t = tr(v);
    if (t != null && t !== v) n.nodeValue = t;
  }
  function trAttrs(el) {
    if (el.closest && el.closest('[data-no-i18n]')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v && HAS_FA.test(v)) { const t = tr(v); if (t != null && t !== v) el.setAttribute(a, t); }
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { trTextNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (root.closest(SKIP)) return; trAttrs(root); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: node => (node.nodeType === 1 && node.matches(SKIP)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    let n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) trTextNode(n); else trAttrs(n); }
  }

  let observer = null;
  let pending = new Set();
  let scheduled = false;
  function flush() {
    scheduled = false;
    const roots = [...pending];
    pending = new Set();
    roots.forEach(r => { if (r.isConnected !== false) walk(r); });
  }
  function queue(node) {
    pending.add(node);
    if (!scheduled) { scheduled = true; requestAnimationFrame(flush); }
  }

  function start() {
    walk(document.body);
    if (document.title && HAS_FA.test(document.title)) { const t = tr(document.title); if (t) document.title = t; }
    if (observer) return;
    observer = new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(queue);
        else if (m.type === 'characterData') queue(m.target);
        else if (m.type === 'attributes') queue(m.target);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function stop() { if (observer) { observer.disconnect(); observer = null; } }

  // پیام‌های confirm/alert/prompt خود برنامه
  let dialogsWrapped = false;
  function wrapDialogs() {
    if (dialogsWrapped) return;
    dialogsWrapped = true;
    ['alert', 'confirm', 'prompt'].forEach(name => {
      const orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function (msg, ...rest) {
        const t = typeof msg === 'string' ? tr(msg) : null;
        return orig.call(window, t != null ? t : msg, ...rest);
      };
    });
  }

  window.TP_I18N_EN = {
    start() { wrapDialogs(); start(); this.active = true; },
    stop() { stop(); this.active = false; },
    active: false, tr, walk, dict: TP_EN, patterns: TP_EN_PATTERNS,
  };
})();
