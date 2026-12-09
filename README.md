# جداول الذات | ATHAT Schedule

https://schedule.athat.app

تطبيق خاص لإدارة الجداول المدرسية. النشر الحالي على Cloudflare Worker `athat-schedule`، محمي باستخدام Access وسياسة المالك فقط والتحقق من JWT داخل الخادم. تخزين SQLite عبر Durable Object `ScheduleStore` مع رقم مراجعة لمنع استبدال تعديلات جهاز آخر دون تنبيه.

هذا المستودع عام ويحتوي على الشيفرة فقط. بيانات المعلمين والجدول الأصلي محفوظة في بيئة Cloudflare الخاصة، ولا يجوز إضافتها إلى GitHub. ملف `private-seed.js` الخاص مطلوب للنشر الأولي وهو مستبعد من Git. لا تستبدل نسخة الإنتاج أو مخزن البيانات ولا تعِد تنفيذ ترحيل v1 دون التحقق من الحالة الحالية. إعدادات الخادم: binding `SCHEDULE`، و`ACCESS_AUD` و`OWNER_EMAIL`. يتم النشر حاليًا عبر Cloudflare API وليس GitHub Actions. التعديلات على GitHub لا تنشر تلقائيًا.
