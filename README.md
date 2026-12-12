# أنتيكا (Antika) — مزاد التحف والانتيكات

نسخة أولى شغالة: تسجيل بائع/مشتري، عرض قطعة بصور، مزاد حي باسم صاحب أعلى سعر، لوحة تحكم للبائع (غلق المزاد وقبول آخر سعر)، وإشعار الفائز.

- الموقع (الرابط الرسمي الوحيد): https://simsimserve.github.io/antika-auction/
- قاعدة البيانات: Supabase (Postgres + Auth + Storage + RLS)
- الاستضافة: GitHub Pages (مجاني)

## الملفات
- `index.html` الصفحة الرئيسية والمزادات المفتوحة
- `auction.html` صفحة القطعة والمزايدة وسجل المزايدات
- `auth.html` تسجيل ودخول (بائع/مشتري)
- `dashboard.html` لوحة التحكم (مزاداتي، مزاد جديد، مزايداتي، اللي كسبته، الإشعارات)
- `account.html` الحساب، تبديل الحساب، التأمين، طرق الدفع
- `assets/` التنسيق والسكربتات
- `saat.html`, `fidda.html`, `sajjad.html`, `fawanis.html`, `omlat.html` صفحات الأقسام
- `dalil-qimat-antiqa.html`, `dalil-fanous-nahas.html` أدلة الشراء والتقييم
- `analytics.html` لوحة الزيارات (لصاحب الموقع بس)
- `robots.txt`, `sitemap.xml` للسيرش
- `supabase/schema.sql` الجداول + RLS + الدوال + سياسات التخزين
- `supabase/functions/notify-winner/index.ts` إشعار الفائز بالبريد (سيرفر)
- `SECURITY.md` التقرير الأمني واختبار الاختراق
- `test/e2e.py` اختبار شامل بيشتغل من الطرفية

## التشغيل
1. `schema.sql` على مشروع Supabase (SQL editor أو Management API).
2. `assets/config.js`: حط `SUPABASE_URL` و`SUPABASE_ANON_KEY`.
3. Edge function: `notify-winner` + secrets: `RESEND_API_KEY`, `MAIL_FROM`.
4. النشر: GitHub Pages من فرع `main` (أي دفع على `main` بينشر الموقع).

## الدفع
PayPal هي الوسيلة الأساسية، وحالتها «قيد التفعيل». كل طلبات الدفع بتتسجل في `payment_intents` بحالة `pending_activation` ومفيش أي تحصيل.
