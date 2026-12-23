// TeamPulse — English interface (no Google). ۱۴۰۵/۰۹/۱۷
// فقط وقتی زبان برنامه English است بار می‌شود (applyMetaToUI → _tpEnsureChunk('i18n-en.js')).
// روش: متن‌های رابط (فارسی) را با فرهنگ لغت دقیق به انگلیسی برمی‌گرداند؛ متن کاربر (عنوان کار،
// نام مشتری، یادداشت) چون در فرهنگ نیست دست نمی‌خورد. هر رندر تازه با MutationObserver ترجمه می‌شود.
// افزودن ترجمه: یک سطر به TP_EN یا یک الگو به TP_EN_PATTERNS اضافه کن.
(function () {
  'use strict';

  // ── exact strings (UI only) ───────────────────────────────────────────────
  const TP_EN = {
    'ثبت از پیامک بانک': "Record from bank SMS",
    '📩 ثبت از پیامک بانک': "\ud83d\udce9 Record from bank SMS",
    '📩 از پیامک بانک': "\ud83d\udce9 From bank SMS",
    'متن پیامک': "Message text",
    '📋 چسباندن': "\ud83d\udccb Paste",
    'متن پیامک ذخیره نمی\u200cشود و به سرور نمی\u200cرود': "The message is not saved or sent to the server",
    'متن پیامک واریز یا برداشت بانک را اینجا بچسبانید': "Paste the bank deposit or withdrawal message here",
    'واحد مبلغ در پیامک': "Unit in the message",
    'کدام مبلغ؟': "Which amount?",
    'این تراکنش چیست؟': "What is this transaction?",
    '💰 دریافتی': "\ud83d\udcb0 Received",
    '🧾 هزینه': "\ud83e\uddfe Expense",
    '💰 دریافتی از کدام مشتری؟': "\ud83d\udcb0 Received from which client?",
    'با این مبلغ جور است:': "Matches this amount:",
    'در این متن مبلغ تراکنش پیدا نشد. می\u200cتوانید دریافت یا هزینه را دستی ثبت کنید.': "No transaction amount was found in this text. You can record the payment or expense manually.",
    'این پیامک رمز یا کد تأیید است، نه تراکنش انجام\u200cشده. بعد از رسیدن پیامک برداشت، همان را ثبت کنید.': "This is a password or verification code, not a completed transaction. Record the withdrawal message when it arrives.",
    'متن پیامک نرسید؛ آن را کپی کنید و اینجا بچسبانید.': "The message did not arrive; copy it and paste it here.",
    'مانده\u200cی بدهی همین مبلغ است': "Outstanding balance is this amount",
    'تقسیم بین فاکتورها': 'Split across invoices',
    'تقسیم خودکار': 'Auto-allocate',
    'تقسیم‌شده': 'Allocated',
    'روی حساب می‌ماند': 'On account',
    'روی حساب': 'On account',
    'مبلغ سهم': 'Allocation amount',
    'نسخه آزمایشی': 'Staging',
    'این قابلیت در نسخه آزمایشی غیرفعال است.': 'This feature is disabled on staging.',
    '💳 دریافت آنلاین با کیف\u200cپول بله': '💳 Online payments with Bale wallet',
    'راه\u200cاندازی': 'Set up',
    'متصل ✓': 'Connected ✓',
    'با این اتصال از بُرد جلسات و پرونده\u200cی مشتری «لینک پرداخت» می\u200cفرستی و پرداخت مشتری خودکار ثبت می\u200cشود. پیش\u200cنیاز: حساب پذیرنده\u200cی کیف\u200cپول بله.': 'With this connection you send “payment links” from the sessions board and client files, and the client’s payment is recorded automatically. Requires a Bale wallet merchant account.',
    'دسته\u200cبندی': 'Categorize',
    '📥 کارهای تازه از Google Calendar': '📥 New tasks from Google Calendar',
    'همه «کاری» بمانند': 'Keep all as “Work”',
    'ثبت دسته\u200cبندی': 'Save categories',
    'دسته و فرم هر کار را انتخاب کن. کارهای «مشتریان» اگر شماره یا اسم کامل یک مشتری را داشته باشند، به پرونده\u200cاش وصل می\u200cشوند. برای اینکه رویدادهای یک تقویم همیشه خودکار دسته بگیرند، در تنظیمات ← Google Calendar برایش قانون بگذار.': 'Pick a category and form for each task. “Clients” tasks that contain a client’s number or full name are linked to that client’s file. To have a calendar’s events categorized automatically, add a rule for it in Settings → Google Calendar.',
    'بدون قانون (کاری)': 'No rule (Work)',
    'اعمال روی کارهای قبلی': 'Apply to earlier tasks',
    'رویدادهای تازه\u200cی هر تقویم با این دسته و فرم وارد شوند:': 'Import new events of each calendar with this category and form:',
    'در دسته\u200cی «مشتریان»، اگر شماره یا اسم کامل یک مشتری در رویداد باشد، کار خودکار به پرونده\u200cاش وصل می\u200cشود.': 'In the “Clients” category, if an event contains a client’s number or full name, the task is linked to that client’s file automatically.',
    'قانون این تقویم ذخیره شد؛ رویدادهای تازه با آن وارد می\u200cشوند': 'Calendar rule saved; new events will be imported with it',
    'کار قبلیِ دست\u200cنخورده\u200cای از این تقویم پیدا نشد': 'No untouched earlier tasks from this calendar',
    'اعمال قانون تقویم': 'Apply calendar rule',
    'اعمال شود': 'Apply',
    'جست\u200cوجو در عنوان و یادداشت': 'Search titles and notes',
    'فقط کارهای آمده از گوگل': 'Only tasks from Google',
    'فقط کارهای بدون فرم': 'Only tasks without a form',
    'گوگل': 'Google',
    '👥 اتصال به امور مشتریان': '👥 Link to client affairs',
    'وصل به مشتری موجود…': 'Link to an existing client…',
    'سرنخ در بایگانی': 'Lead in archive',
    'مشتری قطعی': 'Confirmed client',
    'وصل نشود': 'Don’t link',
    'اسم یا شماره\u200cی مشتری': 'Client name or number',
    'هیچ کاری انتخاب نشده.': 'No task selected.',
    'چیزی عوض نشد: کارهای انتخاب\u200cشده همین دسته و فرم را دارند.': 'Nothing changed: the selected tasks already have this category and form.',
    'وارد کردن از این تقویم‌ها هم:': 'Also import from these calendars:',
    'کارهای تازه فقط در تقویم مقصد ثبت می‌شوند؛ ویرایش کاری که از این تقویم‌ها آمده در همان تقویم انجام می‌شود.': 'New tasks are only added to the target calendar; tasks imported from these calendars are edited in their own calendar.',
    'این تقویم هم وارد می‌شود؛ «وارد کردن از گوگل» را بزن': 'This calendar will be imported too; tap “Import from Google”',
    'این تقویم دیگر وارد نمی‌شود': 'This calendar will no longer be imported',
    'در حال ثبت روی سرور...': 'Saving to the server…',
    // ۱۴۰۵/۰۹/۲۰ (۳): امور مشتریان، پرونده‌ها، سرنخ‌ها، تنظیمات، مناسبت‌های تقویم
    'همه دسته‌بندی‌ها': 'All categories', 'بدون دسته‌بندی': 'Uncategorized',
    'با دکمه «افزودن فرم» یک فرم بسازید یا متن فرم آماده را وارد کنید': 'Use “Add form” to build a form or paste a ready-made form text',
    'سرنخ‌ها و بایگانی': 'Leads & archive',
    '🗃 سرنخ‌ها و بایگانی': '🗃 Leads & archive',
    '📋 خلاصه‌ی امروز': '📋 Today\'s summary',
    'هنوز تیک نخورده': 'Not ticked yet',
    '📋 آمادگی جلسه': '📋 Session prep',
    'در ماه جاری جلالی جلسه‌ای ثبت نشده': 'No session logged this month',
    'آمادگی جلسه: خلاصه‌ی جلسه‌ی قبل و اقدام‌های باز': 'Session prep: last session summary and open actions',
    'برای تغییر ترتیب، بکش و رها کن': 'Drag and drop to reorder',
    'ورود از Excel': 'Import from Excel',
    'ورود اکسل': 'Excel import',
    'افزودن دستی': 'Add manually',
    'دانلود Excel': 'Download Excel',
    'دانلود': 'Download',
    'روش نمایش': 'View',
    'جدول': 'Table',
    'فرایند فروش': 'Sales pipeline',
    'راکد پس از (روز)': 'Stale after (days)',
    'فیلتر راکد': 'Stale filter',
    'فقط راکد': 'Stale only',
    'بدون راکد': 'No stale',
    '⚙ فیلتر': '⚙ Filter',
    '☑ انتخاب همه': '☑ Select all',
    '✓ تبدیل به مشتری': '✓ Convert to client',
    '📞 وضعیت ارتباط': '📞 Contact status',
    'لغو انتخاب': 'Clear selection',
    'انتخاب چند مورد': 'Select multiple',
    'ردیف': '#',
    'نام مجموعه': 'Company',
    'نحوه آشنایی': 'Source',
    'وضعیت ارتباط': 'Contact status',
    'فروشگاهی': 'Retail',
    'تولیدی': 'Manufacturing',
    'خدماتی': 'Services',
    'تعمیراتی': 'Repairs',
    'متفرقه': 'Other',
    'تماس نگرفته': 'Not called',
    'تماس گرفته شد': 'Called',
    'نیازمند پیگیری': 'Needs follow-up',
    'مشتری شد': 'Became a client',
    'ناموفق': 'Lost',
    'راکد': 'Stale',
    'پیگیری': 'Follow-up',
    'بدون نام مجموعه': 'No company',
    '☎ تماس': '☎ Call',
    'تبدیل به مشتری': 'Convert to client',
    'تاریخ شروع همکاری': 'Start date',
    '✏️ ویرایش اطلاعات': '✏️ Edit details',
    'نمایش بر اساس دسته‌بندی': 'Group by category',
    'جست‌وجو در سرنخ‌ها و بایگانی...': 'Search leads & archive…',
    'انتخاب همه موارد نمایش‌داده‌شده': 'Select all shown',
    'انتخاب همه': 'Select all',
    'انتخاب این فرد': 'Select this person',
    'عملیات بیشتر': 'More actions',
    'افزودن فرم': 'Add form',
    'اکسل': 'Excel',
    '🔎 کدام مشتری‌ها عضو تیم‌پالس‌اند؟': '🔎 Which clients use TeamPulse?',
    'نفر ثبت‌شده': 'registered',
    'کل دریافتی': 'Total received',
    'کل مانده بدهی': 'Total outstanding',
    'برگزارشده': 'held',
    '🔴 بدهکار': '🔴 Owes',
    '🟢 تسویه': '🟢 Settled',
    'پکیج‌ها': 'Packages',
    'پرداخت‌شده': 'Paid',
    'بدهکار': 'Owes',
    '📑 صورتحساب': '📑 Statement',
    '🛍 خرید': '🛍 Purchase',
    'طلبکار': 'In credit',
    'تسویه': 'Settled',
    'فرم‌های پرونده': 'File forms',
    'فرم آماده‌ای ساخته نشده است': 'No forms created yet',
    'نتیجه‌ای برای جستجو پیدا نشد': 'No results found',
    'فرم‌های پرونده با اسکرول بارگذاری می‌شوند…': 'File forms load as you scroll…',
    'جستجوی مشتری یا فرم...': 'Search client or form…',
    'جستجوی مشتری یا فرم پرونده': 'Search client or file form',
    'فیلترهای بیشتر': 'More filters',
    'پیش‌بینی جریان نقدی ۳۰ روز آینده': '30-day cash-flow forecast',
    'پیش‌بینی جریان نقدی': 'Cash-flow forecast',
    'بازه پیش‌بینی': 'Forecast period',
    'بدون دریافت‌های نامطمئن': 'Without uncertain receipts',
    'اگر همه وصول شوند': 'If all receipts are collected',
    'مانده فعلی حساب‌ها': 'Current account balance',
    'جمع': 'Total',
    'پوشش با چک واگذارشده': 'Covered by handed-off cheques',
    'تعهد پرداخت': 'Payment commitments',
    'چک دریافتی در جریان': 'Pending incoming cheques',
    'دریافت احتمالی': 'Potential receipts',
    'چک دریافتی': 'Incoming cheque',
    'چک پرداختی': 'Outgoing cheque',
    'مانده خرید': 'Outstanding purchase balance',
    'پرداخت پرسنل': 'Staff payment',
    'تأمین‌کننده': 'Supplier',
    'تلاش مجدد': 'Try again',
    'داده‌های پیش‌بینی هنوز کامل نیست.': 'Forecast data is incomplete.',
    'در حال بارگیری داده‌های پیش‌بینی…': 'Loading forecast data…',
    'در این بازه موردی ثبت نشده است.': 'No items in this period.',
    '(ماه جاری)': '(this month)',
    '۳ ماه اخیر': 'Last 3 months',
    'چرخه فروش، دریافت و یادآوری': 'Sales, payment and reminder cycle',
    '↗ افزایش قیمت': '↗ Raise price',
    'عنوان': 'Title',
    'سررسید': 'Due',
    'سررسید گذشته': 'Overdue',
    'بله‌پی': 'Bale Pay',
    '🛒 خرید جدید': '🛒 New purchase',
    'جستجوی یادآوری...': 'Search reminders…',
    'افزایش قیمت تمدیدها': 'Raise renewal prices',
    'افزودن یادآوری': 'Add reminder',
    'عملیات یادآوری': 'Reminder actions',
    'منیجر': 'Manager',
    'طراحی کاور': 'Cover design',
    'دسته‌بندی جدید': 'New category',
    'فیلتر': 'Filter',
    '📌 پین‌شده‌ها': '📌 Pinned',
    'نمایش': 'View',
    'گالری': 'Gallery',
    'فهرست': 'List',
    'فشرده': 'Compact',
    'جستجو در دسته‌بندی، پوشه، یادداشت، فایل و برچسب... (کنترل + K)': 'Search categories, folders, notes, files and tags… (Ctrl + K)',
    'انتخاب حالت نمایش مرکز دانش': 'Knowledge base view mode',
    'نمایش مرکز دانش': 'Knowledge base view',
    'انتقال': 'Move',
    'کپی': 'Copy',
    'پین': 'Pin',
    'تامین‌کننده جدید': 'New supplier',
    '🛍 خریدها': '🛍 Purchases',
    '💸 پرداخت‌ها': '💸 Payments',
    '📋 بدهی‌ها': '📋 Debts',
    '📥 صورتحساب‌های دریافتی': '📥 Received invoices',
    'همه دسته‌ها': 'All categories',
    'تامین‌کننده‌ای ثبت نشده': 'No suppliers yet',
    'جستجو با نام تامین‌کننده…': 'Search by supplier name…',
    'فیلتر دسته': 'Category filter',
    'افزودن تامین‌کننده': 'Add supplier',
    '⏳ امروز آخرین مهلته!': '⏳ Today is the deadline!',
    'پوشه': 'Folder',
    '📁 پوشه': '📁 Folder',
    'آموزش': 'Training',
    'پروژه‌ها': 'Projects',
    'عمومی': 'General',
    'همکاران': 'Colleagues',
    'شماره‌ی فعلی تا وقتی کد شماره‌ی جدید را نزنی عوض نمی‌شود.': 'Your current number stays until you enter the new number\'s code.',
    'اسم‌های برنامه را متناسب با شغل خودت تغییر بده.': 'Rename things in the app to fit your business.',
    'نام موجودیت (مفرد) — مثلاً «شاگرد» یا «مشتری»': 'Entity name (singular) — e.g. “student” or “client”',
    'نام موجودیت (جمع) — مثلاً «شاگردان» یا «مشتریان»': 'Entity name (plural) — e.g. “students” or “clients”',
    'نام رویداد (مفرد) — مثلاً «جلسه» یا «مراجعه»': 'Event name (singular) — e.g. “session” or “visit”',
    'نام رویداد (جمع) — مثلاً «جلسات» یا «مراجعه‌ها»': 'Event name (plural) — e.g. “sessions” or “visits”',
    'بخش‌هایی که الان به کارتان نیاز ندارید را خاموش کنید.': 'Turn off sections you don\'t need right now.',
    'کارها، یادآوری‌ها و پیگیری روزانه': 'Tasks, reminders and daily follow-up',
    'گزارش‌های مالی و خلاصه درآمد': 'Financial reports and income summary',
    'ثبت تامین‌کننده، خرید و بدهی': 'Suppliers, purchases and debts',
    'بررسی و ادغام تکراری‌ها': 'Review and merge duplicates',
    'واحد': 'Unit',
    'کیلو': 'kg',
    'عدد': 'pcs',
    'سفارشی': 'Custom',
    'بسته': 'Pack',
    'قیمت واحد': 'Unit price',
    'نام خدمت جدید': 'New service name',
    'قیمت (تومان)': 'Price (Toman)',
    '⠿ کنار هر خدمت را بکش تا ترتیب آن را تغییر دهی': '⠿ Drag the handle next to a service to reorder',
    'سرنخ راکد → یادآوری پیگیری': 'Stale lead → follow-up reminder',
    'اقدام جلسه بدون موعد → پر کردن موعد': 'Session action without due date → set due date',
    'سررسید پکیج نزدیک → کار در فهرست کارها': 'Package due soon → task in task list',
    'تبدیل به مشتری → چک‌لیست شروع همکاری': 'Converted to client → onboarding checklist',
    'موعد اقدام جلسه (روز بعد از جلسه)': 'Session action due (days after session)',
    'پنجره سررسید پکیج (روز مانده)': 'Package due window (days left)',
    'چهار قانون آماده که بدون موتور پیچیده، کار روزانه را جلو می‌برند. پر کردن موعد اقدام جلسه به‌صورت پیش‌فرض خاموش است و هیچ اقدام خودکاری ساخته نمی‌شود.': 'Four ready-made rules that move daily work forward without a complex engine. Filling session action due dates is off by default and no automatic actions are created.',
    '🔍 تشخیص خودکار: منطقه زمانی': '🔍 Auto-detected: time zone',
    '· زبان مرورگر': '· browser language',
    '⏱️ ساعت فعلی برنامه بر اساس': '⏱️ Current app time based on',
    'مشخص کنید کدام بانک‌های اطلاعاتی در بخش «مناسبت‌ها» و «تولدها» قابل نمایش باشند. انتخاب‌های سریع داخل خود تقویم مستقل از این تنظیمات هستند.': 'Choose which sources appear under “Occasions” and “Birthdays”. Quick choices inside the calendar are independent of these settings.',
    'تاریخ مناسبت‌های قمری برای هر سال از تقویم هجری محاسبه می‌شود و تاریخ شمسی ثابتی ندارد.': 'Lunar occasions are calculated from the Hijri calendar each year and have no fixed solar date.',
    'نوع تقویم روی کل برنامه اثر می‌گذارد: اهداف، جلسات، فهرست کارها، عادت‌ها، گزارش‌ها و فاکتورها': 'The calendar type affects the whole app: goals, sessions, task list, habits, reports and invoices',
    'مثلاً: تهران، مازندران': 'e.g. Tehran, Mazandaran',
    'بله‌پی — لینک پرداخت': 'Bale Pay — payment link',
    'توکن بازو و توکن پرداخت کیف‌پولی را از': 'Get the bot token and wallet payment token from',
    'متصل ·': 'Connected ·',
    '· وب‌هوک فعال': '· webhook active',
    'توکن بازو (Bot Token)': 'Bot token',
    'توکن پرداخت کیف‌پولی (Provider Token)': 'Wallet payment token (Provider Token)',
    'ذخیره اتصال بله‌پی': 'Save Bale Pay connection',
    'ثبت وب‌هوک': 'Register webhook',
    'از BotFather': 'from BotFather',
    'خالی = حالت تست WALLET-TEST': 'Empty = WALLET-TEST test mode',
    'اختیاری — اگر خالی باشد از ایمیل گرفته می‌شود': 'Optional — taken from the email if empty',
    'ورود گوگل فقط از همین دکمه انجام می‌شود؛ باز کردن برنامه پنجره گوگل را نشان نمی‌دهد.': 'Google sign-in only happens from this button; opening the app won\'t show the Google window.',
    'ایمیل فرد را وارد کن، بخش‌های مجاز را انتخاب کن و لینک دعوت را برایش بفرست.': 'Enter their email, choose the allowed sections and send them the invite link.',
    'اگر فرد در لیست نیست، خالی بگذار؛ با ایمیل یک پرسنل جدید ساخته می‌شود. اگر انتخاب شود، دعوت به همان رکورد وصل می‌گردد.': 'If the person isn\'t listed, leave it empty; a new staff record is created from the email. If selected, the invite links to that record.',
    'مشاهده و مدیریت پرونده مشتریان': 'View and manage client files',
    'ثبت، مشاهده و پیگیری جلسات': 'Log, view and follow up sessions',
    'برنامه‌ریزی و پیگیری هدف‌ها': 'Plan and track goals',
    'مدیریت عادت‌ها و گزارش انجام': 'Manage habits and completion reports',
    'یادداشت‌ها، پوشه‌ها و فایل‌های دانشی': 'Notes, folders and knowledge files',
    'پرسنل، اعضای پرداختی، نقش‌ها، حقوق و یادآوری‌ها': 'Staff, paid members, roles, salaries and reminders',
    'دانلود اکسل مشتریان': 'Download clients Excel',
    'خروجی اکسل از فهرست مشتریان در بخش پرونده‌ها': 'Excel export of the client list in Files',
    'سرنخ‌ها، ورود از اکسل و افراد بایگانی‌شده': 'Leads, Excel import and archived people',
    'حساب مشتری': 'Client account',
    'پرونده مالی مشتریان، مانده حساب و گروه‌های مشترک': 'Client finances, balances and shared groups',
    'فروش، دریافت، یادآوری و حساب مشتری': 'Sales, payments, reminders and client account',
    'یادآوری‌های مالی و سررسیدها': 'Payment reminders and due dates',
    'این گزینه‌ها در رابط و API اعمال می‌شوند؛ کارهای شخصی مدیر با پیش‌فرض «فقط من» خصوصی می‌مانند.': 'These options apply in the app and API; the manager\'s personal tasks stay private by default (“only me”).',
    'پیش‌فرض پرسنل عادی': 'Default for regular staff',
    'مشاهده کارهای واگذارشده به خودش': 'See tasks assigned to them',
    'فقط کارهایی که مسئول انجام آن‌هاست دیده می‌شود': 'Only tasks they\'re responsible for are visible',
    'تیک‌زدن کارهای خودش': 'Tick their own tasks',
    'امکان تکمیل یا برداشتن تیک کارهای واگذارشده': 'Can complete or untick assigned tasks',
    'ثبت گزارش برای کارهای خودش': 'Report on their own tasks',
    'ثبت نتیجه انجام کار و ویرایش گزارش خودش': 'Log task results and edit their own report',
    'مشاهده کارهای به‌اشتراک‌گذاشته‌شده': 'See shared tasks',
    'دیدن کارهایی که مدیر صریحاً به اشتراک گذاشته': 'See tasks the manager explicitly shared',
    'مشاهده کارهای دسته مشتریان': 'See client-category tasks',
    'دیدن کارهای دسته مشتریان فقط در صورت اجازه مدیر': 'See client-category tasks only if the manager allows',
    'ساخت کار برای خودش': 'Create tasks for themselves',
    'هم‌تیمی بتواند برای خودش کار بسازد': 'Teammate can create their own tasks',
    'ساخت کار برای دیگران': 'Create tasks for others',
    'تعریف کار برای سایر پرسنل': 'Assign tasks to other staff',
    'ویرایش کارهای تعریف‌شده توسط مدیر': 'Edit the manager\'s tasks',
    'ویرایش متن و تنظیمات کار مدیر': 'Edit the text and settings of the manager\'s tasks',
    'حذف کار': 'Delete tasks',
    'حذف کارهای قابل مشاهده': 'Delete visible tasks',
    'مشاهده کارهای سایر پرسنل': 'See other staff\'s tasks',
    'دیدن چک‌لیست دیگر اعضا': 'See other members\' checklists',
    'مشاهده گزارش عملکرد خودش': 'See their own performance report',
    'گزارش روزانه، هفتگی، ماهانه و سالانه خود فرد': 'Their own daily, weekly, monthly and yearly report',
    'مشاهده گزارش عملکرد تیم': 'See team performance report',
    'گزارش عملکرد همه پرسنل مجاز': 'Performance report of all permitted staff',
    'مدیریت چک‌لیست پرسنل': 'Manage staff checklists',
    'تعریف، ویرایش و بررسی کارهای پرسنل': 'Create, edit and review staff tasks',
    'دسترسی پوشه‌های مرکز دانش': 'Knowledge base folder access',
    'تمام مرکز دانش': 'Entire knowledge base',
    'دسته‌بندی کارهای قابل مشاهده': 'Visible task categories',
    'برای دادن دسترسی، «تمام مرکز دانش» یا پوشه‌های موردنظر را انتخاب کن؛ مجوز مرکز دانش خودکار روشن می‌شود.': 'To grant access, choose “Entire knowledge base” or specific folders; knowledge base permission turns on automatically.',
    'هم‌تیمی فقط کارهای دسته‌های انتخاب‌شده را می‌بیند. کارهایی که مستقیم به خودش سپرده شده همیشه دیده می‌شوند. پیش‌فرض: فقط مشتریان.': 'The teammate only sees tasks in the selected categories. Tasks assigned directly to them are always visible. Default: clients only.',
    'مشتری‌ها، جلسات، لیست مشتریان، تقویم، یادآوری، فهرست کارها، ساخت کار برای خودش/دیگران، ویرایش کارهای مدیر. دسترسی مالی حساس، کیف پول و تنظیمات مالکیت ندارد.': 'Clients, sessions, client list, calendar, reminders, task list, creating tasks for self/others, editing the manager\'s tasks. No sensitive finance, wallet or ownership settings.',
    'امور مشتریان، جلسات، لیست مشتریان، تقویم و یادآوری؛ ساخت کار برای خودش و دیگران؛ ویرایش کارهای مدیر؛ بدون کیف پول و تنظیمات حساس.': 'Clients, sessions, client list, calendar and reminders; creating tasks for self and others; editing the manager\'s tasks; no wallet or sensitive settings.',
    'قانون مهم TeamPulse:': 'Important TeamPulse rule:',
    'حفظ داده کاربران اولویت اصلی برنامه است؛ هیچ همگام‌سازی خودکاری نباید داده‌ای را که کاربر آگاهانه ذخیره یا از بکاپ بازگردانی کرده، بی‌اجازه عقب ببرد.': 'Protecting user data comes first; no automatic sync may roll back data the user deliberately saved or restored from a backup without permission.',
    'تمام اطلاعات به‌صورت خودکار و آنی پس از هر تغییر ذخیره می‌شود. همچنین هر روز یک نسخه پشتیبان خودکار گرفته می‌شود.': 'Everything is saved automatically right after each change, and an automatic backup is taken every day.',
    '· ☁️ نسخه سرور': '· ☁️ server copy',
    'برگشت‌ناپذیر': 'irreversible',
    'چهار صفحه از میان دسترسی‌های خود را برای نوار پایین انتخاب کنید و با دکمه‌های بالا و پایین ترتیب بدهید.': 'Choose four pages for the bottom bar and order them with the up/down buttons.',
    'این چیدمان فقط روی همین دستگاه ذخیره می‌شود.': 'This layout is saved on this device only.',
    '❌ نوتیفیکیشن مسدود شده — از تنظیمات مرورگر Allow کن': '❌ Notifications blocked — allow them in browser settings',
    'فعال بودن نوتیفیکیشن روی موبایل برای لپ‌تاپ کافی نیست؛ همین دستگاه را جداگانه فعال کن. اگر تب برنامه باز باشد، یادآور داخل خود صفحه هم نمایش داده می‌شود. برای اعلان سیستم وقتی پنجره بسته است، Chrome باید در پس‌زمینه در حال اجرا بماند.': 'Notifications enabled on your phone don\'t cover this laptop; enable this device separately. If the app tab is open, reminders also show in the page. For system notifications while the window is closed, Chrome must keep running in the background.',
    'زبان تشخیص گفتار را انتخاب کن. حالت «تشخیص خودکار» بر اساس تنظیم «زبان برنامه» در تب کسب‌وکار کار می‌کند (نه زبان مرورگر).': 'Choose the speech recognition language. “Auto-detect” follows the app language in the Business tab (not the browser language).',
    '✅ ورودی صوتی روی این دستگاه پشتیبانی می‌شود. اگر تشخیص داخلی مرورگر پایدار نباشد، ضبط صدا برای تبدیل روی سرور استفاده می‌شود.': '✅ Voice input is supported on this device. If the browser\'s built-in recognition is unstable, a recording is transcribed on the server.',
    'این برنامه قابل استفاده برای هر نوع کسب‌وکاره — می‌تونی اسم‌ها رو متناسب با شغل خودت تغییر بدی، مثلاً به‌جای «شاگرد» بنویس «مشتری»': 'This app works for any business — rename things to fit yours, e.g. “client” instead of “student”',
    'هر دستگاهی که وارد حساب بشه باید جداگانه فعال بشه': 'Each device that signs in must be enabled separately',
    'با کلیک روی آیکون میکروفون کنار هر کادر متنی، می‌توانی به‌جای تایپ، صحبت کنی و متن به‌طور خودکار نوشته شود.': 'Tap the microphone next to any text box to speak instead of typing.',
    'فروش دوره‌ای را در بخش فروش ثبت کن؛ TeamPulse بر اساس سررسید اولین پرداخت و دوره تکرار، یادآوری پرداخت را خودش می‌سازد. وقتی از همین صفحه پرداخت را تأیید کنی، دریافت ثبت می‌شود و سررسید بعدی هم خودکار جلو می‌رود.': 'Record recurring sales under Sales; TeamPulse creates payment reminders from the first due date and repeat period. When you confirm a payment here, it is recorded and the next due date moves forward automatically.',
    'با "وارد کردن فایل پشتیبان" فایل JSON انتخاب‌شده منبع اصلی داده می‌شود؛ داده‌های فعلی با آن جایگزین و همان نسخه روی سرور ثبت می‌شود.': 'With “Import backup file” the chosen JSON becomes the main data source; current data is replaced and that version is saved to the server.',
    'نسخه‌های ساعتی یک روز اخیر، روزانه هفته اخیر، و نسخه‌های هفتگی و ماهانه سرور به‌همراه نسخه‌های همین دستگاه نمایش داده می‌شود. تاریخ و خلاصه هر نسخه را ببین، سپس آگاهانه نسخه موردنظر را انتخاب کن؛ هیچ نسخه‌ای خودکار بازیابی نمی‌شود.': 'Hourly versions from the last day, daily versions from the last week, and weekly/monthly server versions are shown along with this device\'s versions. Check each version\'s date and summary, then choose deliberately; nothing is restored automatically.',
    'بوده و میانگین دریافتی': 'and the average received',
    'بوده است. برای تحلیل تغییرات، حداقل یک ماه دیگر داده لازم است.': '. At least one more month of data is needed to analyse changes.',
    'نوروز': 'Nowruz',
    'عید نوروز': 'Nowruz holiday',
    'زادروز زرتشت': 'Zoroaster\'s birthday',
    'روز جمهوری اسلامی ایران': 'Islamic Republic Day',
    'روز طبیعت': 'Nature Day (Sizdah Bedar)',
    'روز ملی فناوری هسته‌ای': 'National Nuclear Technology Day',
    'روز بزرگداشت عطار نیشابوری': 'Attar of Nishapur Day',
    'روز بزرگداشت سعدی': 'Saadi Day',
    'تأسیس سپاه پاسداران': 'IRGC founding day',
    'روز ملی خلیج فارس': 'National Persian Gulf Day',
    'روز معلم': 'Teachers\' Day',
    'روز پاسداشت زبان فارسی و بزرگداشت فردوسی': 'Persian Language & Ferdowsi Day',
    'روز بزرگداشت ملاصدرا': 'Mulla Sadra Day',
    'فتح خرمشهر': 'Liberation of Khorramshahr',
    'رحلت امام خمینی': 'Death of Imam Khomeini',
    'قیام ۱۵ خرداد': '15 Khordad uprising',
    'روز جهانی صنایع دستی': 'World Crafts Day',
    'شهادت دکتر مصطفی چمران': 'Martyrdom of Dr Mostafa Chamran',
    'روز قوه قضائیه': 'Judiciary Day',
    'روز صنعت و معدن': 'Industry & Mining Day',
    'روز قلم': 'Pen Day',
    'روز بهزیستی و تأمین اجتماعی': 'Welfare & Social Security Day',
    'روز بزرگداشت شیخ شهاب‌الدین سهروردی': 'Suhrawardi Day',
    'روز حقوق بشر اسلامی': 'Islamic Human Rights Day',
    'روز خبرنگار': 'Journalists\' Day',
    'سالروز کودتای ۲۸ مرداد': 'Anniversary of the 1953 coup',
    'روز بزرگداشت ابوعلی سینا و روز پزشک': 'Avicenna Day & Physicians\' Day',
    'روز کارمند': 'Employees\' Day',
    'روز بزرگداشت زکریای رازی و روز داروساز': 'Razi Day & Pharmacists\' Day',
    'روز مبارزه با تروریسم': 'Day against Terrorism',
    'روز تعاون': 'Cooperatives Day',
    'روز شعر و ادب فارسی': 'Persian Poetry & Literature Day',
    'آغاز هفته دفاع مقدس': 'Start of Sacred Defence Week',
    'روز آتش‌نشانی و ایمنی': 'Firefighting & Safety Day',
    'روز بزرگداشت مولوی': 'Rumi Day',
    'روز نیروی انتظامی': 'Police Day',
    'روز دامپزشکی': 'Veterinary Day',
    'روز بزرگداشت حافظ': 'Hafez Day',
    'روز ملی پارالمپیک': 'National Paralympic Day',
    'روز تربیت بدنی و ورزش': 'Physical Education & Sports Day',
    'روز آمار و برنامه‌ریزی': 'Statistics & Planning Day',
    'روز نوجوان': 'Youth Day',
    'روز دانش‌آموز': 'Students\' Day (school)',
    'روز فرهنگ عمومی': 'Public Culture Day',
    'روز کتاب و کتاب‌خوانی': 'Book & Reading Day',
    'روز نیروی دریایی': 'Navy Day',
    'روز دانشجو': 'University Students\' Day',
    'روز پژوهش': 'Research Day',
    'شب یلدا': 'Yalda Night',
    'روز ایمنی در برابر زلزله': 'Earthquake Safety Day',
    'روز جهانی مقاومت': 'World Resistance Day',
    'قیام مردم قم': 'Qom uprising',
    'روز هوای پاک': 'Clean Air Day',
    'بازگشت امام خمینی به ایران': 'Imam Khomeini\'s return to Iran',
    'پیروزی انقلاب اسلامی ایران': 'Islamic Revolution Victory Day',
    'روز بزرگداشت خواجه نصیرالدین طوسی و روز مهندس': 'Nasir al-Din Tusi Day & Engineers\' Day',
    'روز احسان و نیکوکاری': 'Charity Day',
    'روز درختکاری': 'Arbor Day',
    'روز ملی شدن صنعت نفت ایران': 'Oil Nationalization Day',
    'سال نو میلادی': 'New Year\'s Day',
    'روز جهانی آموزش': 'International Day of Education',
    'روز جهانی مبارزه با سرطان': 'World Cancer Day',
    'روز ولنتاین': 'Valentine\'s Day',
    'روز جهانی زبان مادری': 'International Mother Language Day',
    'روز جهانی زنان': 'International Women\'s Day',
    'روز جهانی شادی': 'International Day of Happiness',
    'روز جهانی نوروز': 'International Nowruz Day',
    'روز جهانی آب': 'World Water Day',
    'روز جهانی آگاهی از اوتیسم': 'World Autism Awareness Day',
    'روز جهانی بهداشت': 'World Health Day',
    'روز زمین': 'Earth Day',
    'روز جهانی کتاب': 'World Book Day',
    'روز جهانی کارگر': 'International Workers\' Day',
    'روز جهانی خانواده': 'International Day of Families',
    'روز جهانی ارتباطات': 'World Telecommunication Day',
    'روز جهانی محیط زیست': 'World Environment Day',
    'روز جهانی پناهندگان': 'World Refugee Day',
    'روز جهانی دوستی': 'International Day of Friendship',
    'روز جهانی جوانان': 'International Youth Day',
    'روز جهانی سوادآموزی': 'International Literacy Day',
    'روز جهانی صلح': 'International Day of Peace',
    'روز جهانی گردشگری': 'World Tourism Day',
    'روز جهانی سالمندان': 'International Day of Older Persons',
    'روز جهانی معلم': 'World Teachers\' Day',
    'روز جهانی سلامت روان': 'World Mental Health Day',
    'روز جهانی غذا': 'World Food Day',
    'روز جهانی دیابت': 'World Diabetes Day',
    'روز جهانی کودک': 'World Children\'s Day',
    'روز جهانی ایدز': 'World AIDS Day',
    'روز جهانی افراد دارای معلولیت': 'International Day of Persons with Disabilities',
    'روز جهانی حقوق بشر': 'Human Rights Day',
    'کریسمس': 'Christmas',
    'آغاز سال هجری قمری': 'Islamic New Year',
    'تاسوعای حسینی': 'Tasu\'a',
    'عاشورای حسینی': 'Ashura',
    'اربعین حسینی': 'Arba\'een',
    'رحلت پیامبر اکرم و شهادت امام حسن مجتبی': 'Prophet\'s passing & martyrdom of Imam Hasan',
    'شهادت امام رضا': 'Martyrdom of Imam Reza',
    'شهادت امام حسن عسکری': 'Martyrdom of Imam Hasan al-Askari',
    'میلاد پیامبر اکرم و امام جعفر صادق': 'Prophet\'s birthday & Imam Sadiq\'s birthday',
    'شهادت حضرت فاطمه زهرا': 'Martyrdom of Fatimah al-Zahra',
    'میلاد امام علی': 'Imam Ali\'s birthday',
    'مبعث پیامبر اکرم': 'Prophet\'s Mission (Mab\'ath)',
    'میلاد امام حسین': 'Imam Husayn\'s birthday',
    'میلاد حضرت عباس': 'Abbas\'s birthday',
    'میلاد امام سجاد': 'Imam Sajjad\'s birthday',
    'میلاد امام مهدی': 'Imam Mahdi\'s birthday',
    'میلاد امام حسن مجتبی': 'Imam Hasan\'s birthday',
    'شب قدر': 'Night of Qadr',
    'شهادت امام علی': 'Martyrdom of Imam Ali',
    'عید فطر': 'Eid al-Fitr',
    'تعطیل عید فطر': 'Eid al-Fitr holiday',
    'شهادت امام جعفر صادق': 'Martyrdom of Imam Sadiq',
    'عید قربان': 'Eid al-Adha',
    'عید غدیر خم': 'Eid al-Ghadir',
    // ۱۴۰۵/۰۹/۲۰: تنظیمات حساب پرسنل (تغییر رمز، دسترسی من، نمایش در جستجو)
    'مبلغ (تومان)': 'Amount (Toman)',
    'مبلغ دریافتی (تومان)': 'Amount received (Toman)',
    'مبلغ این دوره (تومان)': 'Amount this period (Toman)',
    'مبلغ مورد انتظار (تومان)': 'Expected amount (Toman)',
    'مبلغ مرجع (تومان)': 'Reference amount (Toman)',
    'حقوق ثابت ماهانه (تومان)': 'Fixed monthly salary (Toman)',
    'بدهی قبلی (تومان)': 'Previous debt (Toman)',
    'مبلغ کل / دوره‌ای (تومان)': 'Total / per-period amount (Toman)',
    'پرداختی حال حاضر (تومان)': 'Paid now (Toman)',
    'درهم': 'AED', 'دلار': 'USD', 'یورو': 'EUR', 'ارز اصلی حساب': 'Main currency', 'واحد پول': 'Currency',
    'جمع‌ها، مانده‌ها و گزارش‌های مالی با این ارز حساب می‌شوند. مبلغ‌های ثبت‌شده تبدیل نمی‌شوند.': "Totals, balances and financial reports use this currency. Recorded amounts aren't converted.",
    'دسترسی من': 'My access', 'رمز جدید': 'New password', 'تکرار رمز جدید': 'Repeat new password',
    'رمز جدید باید حداقل ۸ کاراکتر باشد': 'The new password must be at least 8 characters',
    'تکرار رمز جدید یکسان نیست': "The new passwords don't match",
    'اگر رمز را فراموش کردی، در صفحه ورود همین شماره را بزن؛ کد پیامکی برایت می‌آید و رمز جدید می‌گذاری.': "Forgot your password? Enter this number on the sign-in page — you'll get an SMS code and can set a new password.",
    'کسب‌وکارهایی که شماره یا ایمیل تأییدشده‌ی من را دارند، ببینند در تیم‌پالس عضوم (تا بتوانند صورتحساب‌هایم را مستقیم بفرستند؛ هر درخواستی را خودم می‌پذیرم یا رد می‌کنم).': 'Let businesses that have my verified phone or email see that I use TeamPulse (so they can send my invoices directly; I accept or decline each request myself).',
    'دیگران می‌توانند ببینند عضو تیم‌پالس هستید ✓': 'Others can see you use TeamPulse ✓',
    'دیگر در جستجوی کسب‌وکارها نشان داده نمی‌شوید ✓': "You no longer appear in business searches ✓",
    'ذخیره نشد؛ دوباره امتحان کنید': "Couldn't save; please try again",
    // ۱۴۰۵/۰۹/۲۰: تب کارهای پرسنل، نوار عقب‌افتاده، شماره اولویت
    '+ کار پرسنل': '+ Staff task', 'همه پرسنل': 'All staff', 'موردی نیست.': 'Nothing here.', 'پرسنل بدون نام': 'Unnamed staff',
    'انجام‌شده': 'Done', 'انجام‌شده امروز': 'Done today', 'بعد': 'Later', 'قدیمی‌تر': 'Older', '🗑 حذف کامل': '🗑 Delete completely',
    'برداشتن تیک': 'Untick', 'تیک انجام': 'Mark done', 'بدون عنوان': 'Untitled', 'کار جدید در': 'New task in',
    'هر ۹ شماره‌ی اولویت امروز پر است': "All 9 of today's priority numbers are taken",
    'کار دیگری برای امروز نداری.': 'No other tasks for today.', '🎉 امروز کاری نداری!': '🎉 Nothing to do today!',
    'در این دسته برای امروز کاری نیست.': 'No tasks in this category today.',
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
    'نکته‌های مهم': 'Key notes', 'مرور و ارزیابی': 'Review', 'مالی': 'Finance', 'پیام': 'Message', 'موضوعات': 'Topics', 'رویدادها و یادآوری': 'Events & reminders',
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
    'سیاست مالی': 'Financial policy', 'ذخیره سیاست مالی': 'Save financial policy',
    'هزینه ماهانه پول (٪)': 'Monthly cost of money (%)', 'حداقل سود قابل قبول (٪)': 'Minimum acceptable margin (%)',
    'هزینه ثابت ماهانه': 'Fixed monthly cost', 'سیاست مالی ذخیره شد ✓': 'Financial policy saved ✓',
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

    // ── new task window ──
    // پنجره‌ی کار جدید (۱۴۰۵/۰۹/۱۹–۲۰)
    'خودکار': 'Auto', 'فرم': 'Form', 'اولویت امروز': "Today's priority", 'همکار': 'Colleague', 'برداشتن': 'Remove', 'راهنما': 'Help',
    'دعوت همکار به این کار': 'Invite a colleague to this task', 'افزودن فرم به این کار': 'Add a form to this task', 'برداشتن فرم از این کار': 'Remove the form from this task',
    'راهنمای نوشتن کار و میان‌برها': 'How to write tasks and shortcuts', 'انتخاب شماره‌ی اولویت در لیست امروز (۱-۳-۵)': "Pick a priority number in today's list (1-3-5)",
    'شماره‌ی اولویت در لیست امروز': "Priority number in today's list", '۱ بزرگ': '1 big', '۳ متوسط': '3 medium', '۵ کوچک': '5 small',
    'تمرکز اصلی': 'Main focus', 'کارهای مهم': 'Important', 'کارهای سریع': 'Quick wins',
    'هر ۹ شماره‌ی امروز پر است؛ اول یکی را از لیست امروز آزاد کن.': "All 9 of today's numbers are taken; free one in today's list first.",
    'ساعت آزاد': 'Free times', '(بزن تا تاریخ و ساعت گذاشته شود)': '(tap to set date and time)', 'این روز تا ساعت ۲۲ وقت آزادی ندارد': 'No free time on this day until 22:00',
    'چند کار نوشتی؟': 'Several tasks?', 'جداشان کن': 'Split them', 'در حال جدا کردن…': 'Splitting…', 'جدا کن': 'Split', 'همان یک کار بماند': 'Keep as one task', '↩ برگشت به متن خودم': '↩ Back to my text',
    'ساعت آزاد نزدیک:': 'Nearby free times:', 'یک کار با ریزکار': 'One task with subtasks', 'هر خط یک کار': 'One task per line',
    'از کارهای قبلی · Tab': 'From earlier tasks · Tab', 'کسی با این اسم پیدا نشد': 'No one with that name', 'اسم مشتری یا همکار را بنویس': 'Type a client or colleague name',
    'وقت آزادی نمانده': 'No free time left', 'کاری ›': 'Work ›', 'کاری ثبت نشده': 'No tasks', 'قرارهای کاری': 'Work meetings', 'امروز ↩': 'Today ↩', 'برگشت به امروز': 'Back to today', 'خلاصه': 'Summary',
    'نمای خلاصه (نقطه‌ها)': 'Summary view (dots)', 'جزئیات بیشتر: عنوان و ساعت کارها در هر روز': 'More details: task titles and times in each day', 'جزئیات یا حذف برای هر مورد': 'details or delete for each one', 'بدون ساعت': 'No time',
    'برداشتن فرم': 'Remove form', 'بستن راهنما': 'Close help', 'افزودن به کار': 'Add to task',
    'آزاد': 'Free', 'دسته: خودکار': 'Category: auto', 'مشتری': 'Client', 'شماره اولویت امروز': "Today's priority number",
    'زمان': 'Time',
    '(یک بار، برای کار و فرم)': '(shared by the task and form)',
    'یادآوری و تکرار': 'Reminder and repeat',
    'مشتری مرتبط': 'Linked client',
    'تاریخ و ساعت، همان زمان کار (بالا)': 'Date and time use the task schedule above',
    'تاریخ، همان زمان کار (بالا)': 'Date uses the task schedule above',
    'ساعت، همان زمان کار (بالا)': 'Time uses the task schedule above',
    'فرم کار': 'Task form', 'بدون فرم': 'No form', 'اطلاعات مشتری': 'Client details', 'مشخصات': 'Details',
    'نام و نام خانوادگی': 'Full name', 'شهر': 'City', 'آدرس': 'Address', 'لینک': 'Link', 'زمان و مبلغ': 'Time & amount',
    'مبلغ کل': 'Total amount', '+ آیتم دیگر': '+ Another item', 'جزئیات بیشتر': 'More details',
    'توضیحات': 'Notes', 'ریزکارها': 'Subtasks', 'هنوز ریزکاری تعریف نشده': 'No subtasks yet', 'زمان‌بندی': 'Schedule',
    'هفته دیگر': 'Next week', 'مدت (دقیقه)': 'Duration (minutes)', 'یک روز در میان': 'Every other day',
    'بدون یادآوری': 'No reminder', 'روزهای هفته را انتخاب کن:': 'Choose the weekdays:',
    'نوتیفیکیشن غیرفعال است؛ یادآوری‌ها نمی‌رسند.': 'Notifications are off; reminders will not arrive.', 'فعال‌سازی': 'Turn on',
    'روتین‌ها': 'Routines', 'مسئول و دسترسی': 'Assignee & access',
    'کار شخصی من': 'My personal task', 'فقط من': 'Only me', 'فقط مسئول انجام': 'Only the assignee', 'افراد انتخاب‌شده': 'Selected people',
    'اعضای مجاز تیم': 'Permitted team members', 'گزارش لازم نیست': 'No report needed', 'گزارش اختیاری': 'Report optional',
    'گزارش الزامی': 'Report required', 'فایل لازم نیست': 'No file needed', 'فایل اختیاری': 'File optional', 'فایل الزامی': 'File required',
    'نیاز به تأیید مدیر دارد': 'Needs manager approval', 'بدون شماره اولویت': 'No priority number',
    'اگر تاریخ کار امروز باشد، با همین شماره بالای لیست امروز می‌آید.': "If the task is for today, it appears at the top of today's list with this number.",
    'مرتبط با هدف': 'Linked goal', 'هیچ‌کدام': 'None', '+ ذخیره': '+ Save', 'ذخیره و بعدی': 'Save & next',
    'ورودی صوتی (تبدیل گفتار به متن)': 'Voice input (speech to text)', 'آدرس یا نام تالار': 'Address or venue name',
    'لینک لوکیشن را از نشان یا گوگل‌مپ کپی کن و این را بزن': 'Copy the location link from Neshan or Google Maps and tap this',
    'از تقویم انتخاب کن': 'Pick from calendar', 'انتخاب از تقویم': 'Pick from calendar', 'جزئیات...': 'Details…',
    'مثلاً: پیام بده، فایل را بفرست...': 'e.g. send a message, send the file…', 'جزئیات': 'Details',
    // ── finance ──
    'درآمد': 'Income', 'هزینه': 'Expense', 'پرداختی پرسنل': 'Staff payouts', 'ابزارهای مالی': 'Finance tools',
    'فروش‌ها': 'Sales', 'دریافتی‌ها': 'Payments received', 'یادآوری‌ها': 'Reminders', 'مانده حساب‌ها': 'Balances',
    'این ماه': 'This month', 'ماه قبل': 'Previous month', 'امسال': 'This year', 'خدمات و محصولات': 'Services & products',
    'خدمت / محصول': 'Service / product', 'مجری': 'Provider', 'شروع / سررسید پرداخت': 'Start / payment due', 'عملیات': 'Actions',
    'ثبت فروش این دوره': 'Record sale for this period', 'ویرایش فروش': 'Edit sale', 'حذف فروش': 'Delete sale',
    'سررسید پرداخت:': 'Payment due:', 'یک‌بار': 'One-time', 'پاداش': 'Bonus', 'از یادآوری': 'From reminder', 'موارد بیشتر': 'More items',
    'جستجو با نام...': 'Search by name…', 'میانبرهای مالی': 'Finance shortcuts', 'جست‌وجو در همین فهرست…': 'Search this list…',
    'جست‌وجو در همین فهرست': 'Search this list', 'فیلتر مشتری': 'Client filter', 'افزودن خرید': 'Add purchase',
    'همهٔ دریافت‌ها و پرداخت‌ها در یک نمای واحد': 'All money in and out in one view', 'بستن سال مالی': 'Close fiscal year',
    'خروجی اکسل': 'Export to Excel', 'سال مالی': 'Fiscal year', 'همه سال‌ها': 'All years', 'نوع تراکنش': 'Transaction type',
    'دریافت مشتری': 'Client payment', 'حقوق و پرسنل': 'Salary & staff', 'حساب مالی': 'Account', 'همه حساب‌ها': 'All accounts',
    'از تاریخ': 'From', 'تا تاریخ': 'To', 'ورود وجه': 'Money in', 'تومان · نتایج فیلترشده': 'Toman · filtered results',
    'خروج وجه': 'Money out', 'تومان · هزینه و حقوق': 'Toman · expenses & salary', 'خالص جریان نقدی': 'Net cash flow', 'تومان': 'Toman',
    'نوع': 'Type', 'طرف حساب': 'Party', 'شرح': 'Description', 'مبلغ': 'Amount', 'دریافت از مشتری': 'Payment from client',
    'پرداخت حقوق': 'Salary payment', 'پرداخت ثبت‌شده هنگام ویرایش': 'Payment recorded while editing',
    'تعداد پرسنل و اعضا': 'Staff & members', 'جمع حقوق ثابت ماهانه': 'Total fixed monthly salary', 'پرداختی این ماه': 'Paid this month',
    'حقوق + پاداش/جریمه/پروژه': 'Salary + bonus/penalty/project', 'یادآوری‌های باز': 'Open reminders', 'لیست پرسنل و اعضا': 'Staff & members list',
    'مدیریت نقش‌ها': 'Manage roles', 'نام': 'Name', 'نقش‌ها': 'Roles', 'شماره کارت': 'Card number', 'جمع پرداختی': 'Total paid',
    'سررسید این ماه': 'Due this month', 'پرسنل': 'Staff', 'ثبت پرداخت اصلاحی': 'Record correction payment', 'جزئیات و آمار': 'Details & stats',
    'حساب و کتاب': 'Ledger', 'تغییر رمز': 'Change password', 'پایان همکاری': 'End employment', 'واریز حقوق': 'Pay salary',
    'ثبت دستی پرداخت': 'Record payment manually', 'ازسرگیری همکاری': 'Resume employment', 'یادآوری‌های پرداخت حقوق': 'Salary payment reminders',
    'سررسیدهای نزدیک و یادآوری‌های خودکار': 'Upcoming due dates and automatic reminders', '+ افزودن یادآوری پرداخت حقوق': '+ Add salary reminder',
    'پرسنل/عضو': 'Staff/member', 'سررسید آینده': 'Next due', 'مانده قابل پرداخت': 'Balance due', 'وضعیت': 'Status',
    'تاریخچه پرداخت‌های حقوق': 'Salary payment history', 'نام و نام‌خانوادگی': 'Full name', 'ماه و سال': 'Month & year',
    'حقوق آن ماه': 'Salary for that month', 'حقوق ثابت': 'Fixed salary', 'روند پرداخت پرسنل': 'Staff payment trend',
    'برای مشاهده نمودار و جزئیات، نام پرسنل را انتخاب کنید': 'Choose a staff member to see the chart and details', 'انتخاب پرسنل': 'Choose staff',
    'دانلود PDF': 'Download PDF', 'اشتراک‌گذاری': 'Share', 'ارسال ایمیل': 'Send email', 'چاپ': 'Print', 'حقوق این ماه': "This month's salary",
    'بیشترین حقوق': 'Highest salary', 'میانگین': 'Average', 'مجموع پرداخت': 'Total paid', 'تعداد پرداخت': 'Payments', 'حقوق پایه': 'Base salary',
    'کسورات': 'Deductions', 'هدف حقوق': 'Salary target', 'مقایسه با تیم': 'Compared with team', 'تحلیل هوشمند': 'Smart analysis',
    'حقوق این ماه نسبت به ماه قبل': "This month's salary vs last month", 'منظم': 'Regular', 'پرداخت شد': 'Paid', 'مشاهده فیش': 'View payslip',
    'مشاهده تاریخچه کامل': 'View full history', 'ماه': 'Month', 'حقوق کل': 'Total salary', 'تغییر': 'Change', 'فیش': 'Payslip',
    'بدون تغییر نسبت به ماه قبل': 'No change from last month', 'بدون تغییر مبلغ': 'Amount unchanged', 'میانگین حقوق': 'Average salary',
    'بدون تغییر': 'No change', 'کپی شماره کارت کامل': 'Copy full card number', 'بازه زمانی': 'Period', 'وضعیت مالی': 'Financial status',
    'مانده خالص': 'Net balance', 'درآمد دریافت‌شده − هزینه پرداخت‌شده': 'Income received − expenses paid', 'پیگیری‌های مالی': 'Finance follow-ups',
    'پرداخت': 'Payment', 'روند مالی': 'Financial trend', 'مانده': 'Balance', 'خلاصه هزینه‌ها': 'Expense summary',
    'تغییر نسبت به ماه قبل': 'Change from last month', 'حقوق و دستمزد': 'Payroll', 'مدیریت هزینه‌ها': 'Manage expenses', 'گزارش‌ها': 'Reports',
    'بدهکاران، درآمد ماهانه، بودجه و پیش‌بینی': 'Debtors, monthly income, budget and forecast', 'بودجه ماه': "Month's budget",
    'برای این ماه هنوز بودجه‌ای ثبت نشده است.': 'No budget set for this month yet.', 'تعریف بودجه': 'Set budget',
    'توزیع پکیج‌ها / خدمات': 'Package / service mix', 'بدهکاران': 'Debtors', 'پکیج': 'Package',
    'قرارداد کل': 'Total contract', 'مانده حساب': 'Balance', 'بایگانی‌شده': 'Archived', 'مانده حساب‌های مشترک': 'Shared account balances',
    'پول‌سازترین': 'Top earners', 'خوش‌حساب‌ترین': 'Best payers', 'وفادارترین': 'Most loyal', 'فعال‌ترین اخیر': 'Most active lately',
    'در خطر ریزش': 'At risk of leaving', 'معیار دلخواه': 'Custom metric', 'نمایش اعضای حساب مشترک به‌صورت جداگانه': 'Show shared-account members separately',
    'میزان پرداختی': 'Amount paid', 'سرعت پرداخت': 'Payment speed', 'گزارش درآمد ماهانه': 'Monthly income report', 'انتخاب سال': 'Choose year',
    'تومان — مناسب گزارش پایان سال': 'Toman — for the year-end report', 'مشاهده ادامه': 'Show more', 'خلاصه مالی ماه جاری': "This month's finance summary",
    'بازه نمودار': 'Chart period', 'معیار رتبه‌بندی': 'Ranking metric', 'ساخت یا ویرایش معیار دلخواه': 'Create or edit custom metric',
    'نمایش جزئیات امتیاز': 'Show score details', 'انتخاب سال گزارش درآمد': 'Choose income report year', 'بعدا': 'Later',
    // ── month/year calendar ──
    'ماه بعد': 'Next month', 'سال قبل': 'Previous year', 'سال بعد': 'Next year', 'نمای ماه': 'Month view', 'نمای سال': 'Year view',
    'نمای تقویم': 'Calendar view', 'بستن تقویم': 'Close calendar', 'هفته': 'Week', 'سال': 'Year',
    'نمایش کارهای تکراری': 'Show repeating tasks', '+ مناسبت': '+ Occasion', 'مناسبت': 'Occasion', 'یادآور': 'Reminder',
    'کم': 'Less', 'زیاد': 'More', 'در این دسته برای این روز کاری نیست.': 'No tasks in this category for this day.',
    'در Google Calendar صاحب حساب ثبت شد ✓': "Added to the account owner's Google Calendar ✓",
    // ── Google connection lost / disconnect confirm (1405/09/20) ──
    'Google Calendar وصل نیست': 'Google Calendar is not connected', 'اتصال دوباره': 'Reconnect', 'بله، قطع شود': 'Yes, disconnect',
    'قطع Google Calendar': 'Disconnect Google Calendar', 'قطع Google Drive': 'Disconnect Google Drive',
    'اتصال Google Calendar قطع شود؟ بعد از قطع، کارهای تازه (از جمله کارهایی که هم‌تیمی‌ها با تیک گوگل می‌سازند) در تقویمت ثبت نمی‌شوند تا دوباره وصل شوی.':
      'Disconnect Google Calendar? New tasks (including ones teammates create with the Google tick) will not be added to your calendar until you reconnect.',
    'اتصال Google Drive قطع شود؟ بعد از قطع، پشتیبان خودکار در Drive گرفته نمی‌شود تا دوباره وصل شوی.':
      'Disconnect Google Drive? Automatic backups to Drive stop until you reconnect.',
    'اجازه‌ی تقویم کامل نیست': 'Calendar permission is incomplete',
    'در صفحه‌ی گوگل اجازه‌ی «دیدن، ویرایش، ساختن و حذف رویدادها» داده نشد؛ برای همین کارها در تقویمت ثبت نمی‌شوند (کارهای هم‌تیمی‌ها هم). یک‌بار اتصال را قطع کن، دوباره «اتصال با گوگل» را بزن و در صفحه‌ی گوگل همه‌ی تیک‌ها را بزن.':
      'On the Google screen the “see, edit, create and delete events” permission was not given, so tasks (including teammates’ tasks) cannot be added to your calendar. Disconnect once, tap “Connect Google” again and tick every box on the Google screen.',
    'وصل است ولی اجازه‌ی ساختن رویداد داده نشده؛ قطع کن، دوباره وصل شو و در صفحه‌ی گوگل همه‌ی تیک‌ها را بزن':
      'Connected, but permission to create events was not given; disconnect, reconnect and tick every box on the Google screen',
    'رمز فعلی (اگر با گوگل وارد شده‌ای و رمز نداری، خالی بگذار)': 'Current password (leave empty if you signed in with Google and have no password)',
    'تکمیل حساب کاربری': 'Complete your profile', 'ثبت نشده': 'Not set', 'اتصال حساب گوگل': 'Connect Google account', 'وصل نیست': 'Not connected',
    'هنوز تأیید نشده': 'Not verified yet', 'تأیید شده': 'Verified',
    // toasts / misc
    'ترجمه خودکار در دسترس نیست؛ اتصال یا دسترسی به Google Translate را بررسی کن': 'Automatic translation is unavailable',
    'تنظیمات منطقه ذخیره شد ✓': 'Region settings saved ✓', 'کار روی دستگاه ذخیره شد ✓': 'Task saved on this device ✓',
    'مدیریت مشتریان': 'Client management', 'مدیریت شاگردان': 'Student management',
  };

  // entity words the owner can rename (defaults only)
  const ENTITY = {
    'شاگرد': 'student', 'شاگردان': 'students', 'مشتری': 'client', 'مشتریان': 'clients', 'جلسه': 'session', 'جلسات': 'sessions',
    'مراجعه': 'visit', 'مراجعه‌ها': 'visits', 'نوبت': 'appointment', 'نوبت‌ها': 'appointments', 'نوبت ها': 'appointments', 'کار': 'task', 'عادت': 'habit', 'هدف': 'goal', 'کار مرتبط': 'linked task',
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
  function gcalAgo(w) {
    const ww = w === 'هنوز دریافت نشده' ? 'not yet' : w === 'همین الان' ? 'just now'
      : w.replace(/ دقیقه پیش$/, ' min ago').replace(/ ساعت پیش$/, ' h ago').replace(/ روز پیش$/, ' days ago');
    return ww.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  }
  const TP_EN_PATTERNS = [
    // ۱۴۰۵/۰۹/۲۴ صندوق «تازه از گوگل»
    [/^📥 (\S+) کار تازه از Google Calendar هنوز دسته‌بندی نشده$/, (m, n) => `📥 ${n} new task(s) from Google Calendar not categorized yet`],
    [/^(.+) \(پیشنهاد\)$/, (m, x) => { const t = tr(x); return t ? `${t} (suggested)` : null; }],
    [/^(\S+) کار در دسته‌ی «کاری» ماند$/, (m, n) => `${n} task(s) kept as “Work”`],
    [/^(\S+) کار دسته‌بندی شد( · (\S+) کار به مشتری وصل شد)?$/, (m, n, x, k) => `${n} task(s) categorized${k ? ` · ${k} linked to a client` : ''}`],
    // ۱۴۰۵/۰۹/۲۴ قانون تقویم گوگل
    [/^قانون این تقویم روی (\S+) کار قبلی که از آن آمده‌اند و هنوز دسته و فرم نگرفته‌اند اعمال شود؟$/, (m, n) => `Apply this calendar’s rule to ${n} earlier task(s) from it that have no category or form yet?`],
    [/^قانون روی (\S+) کار اعمال شد$/, (m, n) => `Rule applied to ${n} task(s)`],
    // ۱۴۰۵/۰۹/۲۴ ویرایش گروهی کارها
    [/^فرم (\S+) کار که فرم دیگری دارند هم عوض شود$/, (m, n) => `Also replace the form of ${n} task(s) that have another form`],
    [/^وصل به (.+)$/, (m, n) => n === 'مشتری موجود…' ? null : `Link to ${n}`],
    [/^با شماره (.+)$/, (m, n) => `with number ${n}`],
    [/^(\S+) کار انتخاب‌شده هنوز به پرونده‌ی کسی وصل نیست\. کار وصل‌شده در بُرد جلسات و پرونده‌ی همان مشتری دیده می‌شود\.$/, (m, n) => `${n} selected task(s) aren’t linked to a client yet. Linked tasks show on the sessions board and in that client’s file.`],
    [/^چیزی عوض نشد: (\S+) کار فرم دیگری دارند/, (m, n) => `Nothing changed: ${n} task(s) have another form (tick “also replace the form” to change them).`],
    [/^(\S+) کار به‌روزرسانی شد( · .*)?$/, (m, n, rest) => {
      let out = `${n} task(s) updated`;
      String(rest || '').split(' · ').filter(Boolean).forEach(p => {
        let x;
        if ((x = p.match(/^(\S+) کار فرمش عوض نشد/))) out += ` · ${x[1]} kept their form (had another form)`;
        else if ((x = p.match(/^(\S+) کار به مشتری وصل شد(?: \((\S+) پرونده‌ی تازه\))?/))) out += ` · ${x[1]} linked to a client${x[2] ? ` (${x[2]} new file(s))` : ''}`;
      });
      return out;
    }],
    // ۱۴۰۵/۰۹/۲۴ نشانگر Google Calendar در فهرست کارها (فقط وقت مشکل)
    [/^Google Calendar \((.+?)\) · (آخرین دریافت|خطا در دریافت): (.+?) — برای دوباره امتحان کردن بزن$/, (m, a, kind, w) => {
      if (kind === 'خطا در دریافت') return `Google Calendar (${a}) · import failed: ${w} — tap to try again`;
      return `Google Calendar (${a}) · last import: ${gcalAgo(w)} — tap to try again`;
    }],
    [/^آخرین دریافت از Google Calendar خطا داد: (.+) — دوباره امتحان می‌شود…$/, (m, e) => `The last Google Calendar import failed: ${e} — trying again…`],
    [/^از Google Calendar (.+) چیزی دریافت نشده — دوباره امتحان می‌شود…$/, (m, w) => `Nothing imported from Google Calendar (last: ${gcalAgo(w)}) — trying again…`],
    // ۱۴۰۵/۰۹/۲۴ منبع دریافت Google Calendar
    [/^⬇️ دریافت از حساب گوگل$/, () => '⬇️ Importing from Google account'],
    [/^· تقویم: (.+)$/, (m, c) => `· Calendar: ${c.split('، ').map(x => x === 'تقویم اصلی' ? 'Main calendar' : x).join(', ')}`],
    [/^آخرین دریافت: (.+?) · هر ۱۰ دقیقه خودکار هم انجام می‌شود$/, (m, w) => {
      const t = w === 'هنوز وارد نشده' ? 'not yet' : w.replace(/^امروز /, 'today ');
      return `Last import: ${tr(t) || t} · also runs automatically every 10 minutes`;
    }],
    // ۱۴۰۵/۰۹/۲۴ تقویم خالی هنگام واردسازی
    [/^در تقویم «(.+?)» در این بازه هیچ رویدادی نیست\. حساب گوگل وصل‌شده: (\S+)\./, (m, cal, acct) =>
      `Calendar “${cal === 'تقویم اصلی' ? 'Main calendar' : cal}” has no events in this range. Connected Google account: ${acct}. If your events are in another Google account, tap “Disconnect” and connect again with that account; if they are in another calendar of this account, tick it under “Also import from these calendars”.`],
    // ۱۴۰۵/۰۹/۲۱ گزارش واردسازی Google Calendar
    [/^(Google Calendar وارد شد ✓ )?تقویم «(.+?)»: (\S+) رویداد بررسی شد — (.+?)(\. روی این دستگاه وارد شد.*| — ثبت روی سرور هنوز تأیید نشده| \(فقط .*\))?$/, (m, ok, cal, n, rest, tail) => {
      const w = { 'جدید': 'new', 'به‌روزرسانی': 'updated', 'بدون تغییر': 'unchanged', 'حذف': 'removed', 'ردشده': 'skipped', 'خطادار': 'failed', 'تقویم خوانده‌نشده': 'calendar(s) not read' };
      const list = rest.split('، ').map(x => { const i = x.indexOf(' '); const k = x.slice(i + 1); return w[k] ? `${x.slice(0, i)} ${w[k]}` : x; }).join(', ');
      const c = cal.split('، ').map(x => x === 'تقویم اصلی' ? 'Main calendar' : x).join(', ');
      let out = `${ok ? 'Google Calendar imported ✓ ' : ''}Calendar “${c}”: ${n} events checked — ${list}`;
      if (tail && tail.startsWith('.')) out += '. Imported on this device, but the server has not confirmed it yet; it will retry automatically and other devices won’t see it until then.';
      else if (tail && tail.startsWith(' —')) out += ' — not yet confirmed by the server';
      else if (tail) out += tail.includes('انتخاب') ? ' (selected calendars only, from 6 months ago to 18 months ahead)' : ' (this calendar only, from 6 months ago to 18 months ahead)';
      return out;
    }],
    // ۱۴۰۵/۰۹/۲۰ (۳)
    [/^(.+) \*$/, (m, x) => { const t = tr(x); return t ? `${t} *` : null; }],
    [/^هنوز (.+?)\u200c?ای ثبت نشده$/, (m, w) => ent(w) ? `No ${ent(w)}s yet` : null],
    [new RegExp('^(\\d{1,2}:\\d{2}) تا (\\d{1,2}:\\d{2})$'), (m, a, b) => `${a}–${b}`],
    [new RegExp('^' + N + ' ساعت و ' + N + ' دقیقه$'), (m, h, mi) => `${h} h ${mi} min`],
    [new RegExp('^' + N + ' ساعت$'), (m, h) => `${h} h`],
    [new RegExp('^' + N + ' دقیقه$'), (m, mi) => `${mi} min`],
    [/^بعدی: (.+)$/, (m, x) => `Next: ${tr(x) || x}`],
    [new RegExp('^بدهکار ' + N + '(م)?$'), (m, n, mm) => `Owes ${n}${mm ? 'M' : ''}`],
    [new RegExp('^طلبکار ' + N + '(م)?$'), (m, n, mm) => `In credit ${n}${mm ? 'M' : ''}`],
    [new RegExp('^' + N + ' نفر$'), (m, n) => `${n} people`],
    [new RegExp('^' + N + ' ت$'), (m, n) => `${n} T`],
    [new RegExp('^' + N + ' ت (بدهی|اعتبار|طلب)$'), (m, n, w) => `${n} T ${({'بدهی':'owed','اعتبار':'credit','طلب':'in credit'})[w]}`],
    [/^کل (.+)$/, (m, w) => ent(w) ? `Total ${ent(w)}` : null],
    [/^(.+) \(([0-9۰-۹]+)\)$/, (m, x, n) => { const t = tr(x); return t ? `${t} (${n})` : null; }],
    [new RegExp('^' + N + ' مانده$'), (m, n) => `${n} left`],
    [new RegExp('^' + N + ' انجام$'), (m, n) => `${n} done`],
    [new RegExp('^\\+' + N + ' نفر$'), (m, n) => `+${n} more`],
    [/^نمای (.+)$/, (m, x) => `View: ${tr(x) || x}`],
    [/^خودکار · (.+)$/, (m, c) => `Auto · ${tr(c) || c}`],
    [new RegExp('^اولویت ' + N + '$'), (m, n) => `Priority ${n}`],
    [/^مثل آخرین کار «(.+)»:$/, (m, c) => `Like the last «${tr(c) || c}» task:`],
    [new RegExp('^' + N + ' ریزکار: (.+)$'), (m, n, x) => `${n} subtasks: ${x}`],
    [/^برای «(.+)»$/, (m, x) => `for «${x}»`],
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
    [new RegExp('^' + N + ' روز دیگر$'), (m, n) => `In ${n} days`],
    [new RegExp('^' + N + ' روز عقب‌افتاده$'), (m, n) => `${n} days overdue`],
    [new RegExp('^احتمال کسری ' + N + ' در تاریخ (.+)$'), (m, n, date) => `Possible shortfall of ${n} on ${tr(date) || date}`],
    [new RegExp('^آخرین انجام: (.+)$'), (m, x) => `Last done: ${tr(x) || x}`],
    [new RegExp('^شروع:? ' + N + '$'), (m, d) => `Start: ${d}`],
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
    [new RegExp('^' + N + ' دقیقه قبل$'), (m, n) => `${n} minutes before`],
    [new RegExp('^' + N + ' ساعت قبل$'), (m, n) => `${n} hour${/^[1۱]$/.test(n) ? '' : 's'} before`],
    [new RegExp('^' + N + ' روز قبل$'), (m, n) => `${n} day${/^[1۱]$/.test(n) ? '' : 's'} before`],
    [new RegExp('^اولویت ' + N + '$'), (m, n) => `Priority ${n}`],
    [new RegExp('^' + N + ' ماه اخیر$'), (m, n) => `Last ${n} months`],
    [new RegExp('^' + N + ' تومان$'), (m, n) => `${n} Toman`],
    [new RegExp('^' + N + ' ت$'), (m, n) => `${n} T`],
    [new RegExp('^سررسید پرداخت: ' + N + '$'), (m, d) => `Payment due: ${d}`],
    [new RegExp('^' + N + ' تراکنش$'), (m, n) => `${n} transactions`],
    [new RegExp('^حقوق ' + MRX + ' ' + N + '$'), (m, mo, y) => `Salary ${MONTH[mo]} ${y}`],
    [new RegExp('^هر ' + N + ' ماه$'), (m, n) => `Every ${n} month${/^[1۱]$/.test(n) ? '' : 's'}`],
    [new RegExp('^' + N + ' پرسنل، ' + N + ' عضو$'), (m, a, b) => `${a} staff, ${b} members`],
    [new RegExp('^از ' + N + '$'), (m, d) => `From ${d}`],
    [new RegExp('^تاریخچه کل فروش‌ها \\(' + N + ' مورد\\)$'), (m, n) => `All sales history (${n} items)`],
    [new RegExp('^پرداخت شد ✓ — ' + N + ' روز تا سررسید آینده$'), (m, n) => `Paid ✓ — ${n} days to next due`],
    [new RegExp('^' + N + ' پرداخت ثبت‌شده$'), (m, n) => `${n} payments recorded`],
    [new RegExp('^حقوق ثابت: ' + N + '$'), (m, n) => `Fixed salary: ${n}`],
    [new RegExp('^' + MRX + ' ' + N + ' — ' + N + ' فروش — جمع ' + N + ' تومان \\(تا اینجا\\)$'), (m, mo, y, c, t) => `${MONTH[mo]} ${y} — ${c} sales — total ${t} Toman (so far)`],
    [/^کار جدید در (.+)$/, (m, x) => `New task in ${tr(x) || x}`],
    [new RegExp('^سال ' + N + '$'), (m, y) => `Year ${y}`],
    [new RegExp('^' + WRX + ' ' + N + ' ' + MRX + ' ' + N + '$'), (m, w, d, mo, y) => `${WEEKDAY[w]} ${d} ${MONTH[mo]} ${y}`],
    [new RegExp('^' + N + ' کار از هم‌تیمی‌ها با تیک Google Calendar منتظر ثبت است\\. برای ثبت در تقویمت یک‌بار در تنظیمات ← اتصال‌ها «اتصال با گوگل» را بزن\\.$'), (m, n) => `${n} task(s) from teammates are waiting to be added to Google Calendar. Go to Settings → Connections and tap “Connect Google” once.`],
    [/^(.+?)( \([^()]+\))? کارهای تازه و کارهایی که هم‌تیمی‌ها با تیک گوگل می‌سازند در تقویمت ثبت نمی‌شوند\.$/, (m, why, when) => {
      const W = {
        'اتصال Google Calendar به تیم‌پالس قطع است.': 'Google Calendar is disconnected from TeamPulse.',
        'گوگل اجازه‌ی تیم‌پالس برای تقویمت را باطل کرد (اجازه منقضی شده یا از حساب گوگل برداشته شده).': "Google revoked TeamPulse's access to your calendar (it expired or was removed from your Google account).",
        'اتصال Google Calendar به‌دست مدیر قطع شد.': 'Google Calendar was disconnected by an administrator.',
        'اتصال Google Calendar از تنظیمات قطع شد.': 'Google Calendar was disconnected from Settings.',
        'اتصال Google Calendar روی سرور خوانده نمی‌شود.': 'The Google Calendar connection cannot be read on the server.',
      };
      return `${W[why] || why}${when ? ' (' + (tr(when.trim().slice(1, -1)) || when.trim().slice(1, -1)) + ')' : ''} New tasks, including ones teammates create with the Google tick, will not be added to your calendar.`;
    }],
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
    return trCurrency(s);
  }
  // ۱۴۰۵/۰۹/۲۰: ارز اصلی حساب — «۷۰۰ درهم»، «مبلغ (GBP) *»: همان ترجمه‌ی نسخه‌ی تومانی، با کد ارز
  const FA_CUR = { 'درهم': 'AED', 'دلار': 'USD', 'یورو': 'EUR' };
  const CUR_RE = /(^|[\s(])(درهم|دلار|یورو|[A-Z]{3})(?=$|[\s)*،,·])/;
  function trCurrency(s) {
    const m = s.match(CUR_RE);
    if (!m || /تومان/.test(s)) return null;
    const code = FA_CUR[m[2]] || m[2];
    const swapped = s.slice(0, m.index) + m[1] + 'تومان' + s.slice(m.index + m[0].length);
    let out = null;
    if (Object.prototype.hasOwnProperty.call(TP_EN, swapped)) out = TP_EN[swapped];
    else for (const [re, fn] of TP_EN_PATTERNS) { const mm = swapped.match(re); if (mm) { const o = fn(...mm); if (o != null) { out = o; break; } } }
    return out == null ? null : String(out).replace(/\bTomans?\b/, code);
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
    // پیکان‌های قبلی/بعدی در چیدمان چپ‌به‌راست برعکس می‌شوند
    if (el.classList && el.classList.contains('tp-wk-nav') && !el.dataset.ltrFlip) {
      const t = (el.textContent || '').trim();
      if (t === '›' || t === '‹') { el.textContent = t === '›' ? '‹' : '›'; el.dataset.ltrFlip = '1'; }
    }
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v && HAS_FA.test(v)) { const t = tr(v); if (t != null && t !== v) el.setAttribute(a, t); }
    }
  }
  // ۱۴۰۵/۰۹/۲۰: placeholder/title خودِ input و textarea هم ترجمه شود (مقدارشان نه)؛ قبلاً با SKIP کنار گذاشته می‌شدند
  function trFieldAttrs(el) {
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
    if (el.closest('[data-no-i18n]')) return;
    trAttrs(el);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { trTextNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (root.closest(SKIP)) { trFieldAttrs(root); return; } trAttrs(root); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: node => { if (node.nodeType === 1 && node.matches(SKIP)) { trFieldAttrs(node); return NodeFilter.FILTER_REJECT; } return NodeFilter.FILTER_ACCEPT; },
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
