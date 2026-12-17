# أنتيكا — تقرير أمني (النسخة الأولى)

التاريخ: 8 ديسمبر 2026 · النطاق: الموقع https://simsimserve.github.io/antika-auction/ وقاعدة البيانات (Supabase project `mwibowhglunvyduuwtnb`).

## المعمارية
- واجهة ثابتة (HTML/CSS/JS) على GitHub Pages — HTTPS إجباري، وCSP متحطة كـ `<meta http-equiv>` جوه كل صفحة.
- **اللي مش متاح على GitHub Pages:** رؤوس HTTP زي `X-Frame-Options` و`HSTS` و`nosniff` و`Referrer-Policy` و`Permissions-Policy`. دي محتاجة استضافة بتتحكم في الرؤوس (مثلاً Cloudflare Pages مع نطاق خاص) — لحد ساعتها الصفحات قابلة للتأطير في موقع تاني.
- قاعدة بيانات Postgres + Auth + Storage على Supabase.
- **مفيش أي صلاحية كتابة مباشرة من المتصفح** على الجداول. كل عملية حساسة بتمر من دوال `SECURITY DEFINER` على السيرفر:
  `create_auction`, `place_bid`, `close_auction`, `create_payment_intent`, `mark_notifications_read`.
- إشعار الفائز بالبريد بيتبعت من Supabase Edge Function (`notify-winner`) بمفتاح service role + Resend، والتحقق كله على السيرفر.

## RLS والصلاحيات
| الجدول | anon | مستخدم مسجل | ملاحظات |
|---|---|---|---|
| profiles | ❌ ممنوع | قراءة/تعديل صفه هو بس (عمودين: الاسم والموبايل) | الإيميل والموبايل ونوع الحساب مش قابلين للتعديل من الواجهة |
| auctions | قراءة بس | قراءة بس | الإنشاء والتعديل عبر دوال فقط |
| bids | قراءة بس | قراءة بس | الإدخال عبر `place_bid` فقط |
| notifications | ❌ ممنوع | صفوفه هو بس | |
| payment_intents | ❌ ممنوع | قراءة صفوفه هو بس | الإنشاء عبر دالة |
| public_profiles (view) | قراءة (الاسم والدور فقط) | قراءة | مفيش إيميل ولا موبايل |

كل الجداول: `enable row level security` + `revoke all ... from anon, authenticated` ثم منح أعمدة محددة فقط.

## نتائج اختبار الاختراق الأساسي (OWASP Top 10)
| # | البند | الاختبار | النتيجة |
|---|---|---|---|
| A01 | Broken Access Control | زائر مجهول يقرأ `profiles` / `notifications` / `payment_intents` | ✅ 401 `permission denied` |
| A01 | Broken Access Control | مشتري يحاول ينشئ مزاد | ✅ 403 `SELLER_ONLY` |
| A01 | Broken Access Control | بائع يزايد على قطعه | ✅ 403 `SELLER_CANNOT_BID` |
| A01 | Broken Access Control | مشتري يغلق مزاد مش بتاعه | ✅ 403 `NOT_OWNER` |
| A01 | Privilege escalation | مستخدم يعدّل `role` لنفسه من `buyer` لـ `seller` | ✅ 403 (العمود مش ممنوح للتعديل) |
| A03 | Injection | تمرير مبالغ/نصوص غريبة عبر RPC | ✅ كل القيم باراميترات Prepared؛ التحقق من النوع والمدى داخل الدالة |
| A04 | Insecure Design | التلاعب بالسعر من الواجهة (تعديل `highest_bid` مباشرة) | ✅ 403 `permission denied for table auctions` |
| A04 | Insecure Design | مزايدة أقل من الحد (`BID_TOO_LOW`) | ✅ 400 `BID_TOO_LOW:82.00` |
| A04 | Insecure Design | مزايدة بعد انتهاء الوقت / على مزاد مقفول | ✅ `AUCTION_ENDED` / `AUCTION_CLOSED` (فحص `now()` و`status` داخل قفل الصف `FOR UPDATE`) |
| A04 | Race condition | مزايدتان متزامنتان | ✅ `SELECT ... FOR UPDATE` بيمنع تجاوز الحد |
| A05 | Security Misconfiguration | رؤوس HTTP | ⚠️ CSP موجودة كـ meta جوه الصفحات. `X-Frame-Options` و`HSTS` و`nosniff` و`Referrer-Policy` و`Permissions-Policy` **مش متاحين على GitHub Pages** — ثغرة معروفة، وحلها استضافة برؤوس مخصصة |
| A05 | Security Misconfiguration | وصول مباشر لجداول عبر REST بلا توكن | ✅ ممنوع (anon key وحده مش كفاية) |
| A07 | Auth Failures | محاولة استدعاء `notify-winner` بجلسة مستخدم تاني | ✅ 403 `not_owner` |
| A07 | Auth Failures | استدعاء الدالة بدون JWT | ✅ 401 (بوابة Supabase بترفض `verify_jwt`) |
| A08 | Data Integrity | إدخال مزايدة بسعر مزيّف مباشرة في `bids` | ✅ 403 `permission denied for table bids` |
| A10 | SSRF | تمرير رابط صورة خارجي في `create_auction` | ✅ `INVALID_IMAGE_PATH` (لازم مسار bucket الموقع ومجلد المستخدم) |
| — | رفع ملفات | رفع نوع غير مسموح / حجم كبير | ✅ Bucket بيقبل `image/jpeg|png|webp` بحد 5MB، والسياسة بتمنع الكتابة خارج مجلد المستخدم |

## اللي لسه محتاج ضبط قبل التشغيل الكامل
1. **PayPal**: التحصيل مقفول. محتاج `PAYPAL_CLIENT_ID` على السيرفر + تأكيد الطلب server-side قبل أي تحصيل.
2. **البريد**: مفتاح Resend لازم يتسجل كـ secret (`RESEND_API_KEY`) لتفعيل إيميل الفائز. الدالة جاهزة ومتحققة، وبترجع `email_not_configured` لحد ما المفتاح يتحط.
3. تحديد معدل (rate limit) على المزايدات لو الموقع اتفتح للعامة — Supabase Auth عنده حد افتراضي، لكن المزايدات نفسها محتاجة حد على مستوى الحافة.
4. تفعيل تأكيد الإيميل (mailer autoconfirm) قبل الإطلاق العام — دلوقتي مقفول عشان التجربة.
