# تكامل شركات الشحن والتوصيل في مصر — بحث وتصميم تكامل

> **تاريخ البحث:** ديسمبر 2026
> **النطاق:** متجر تيشيرتات مطبوعة حسب الطلب (PWA)، يبدأ بمصر، ونسبة كبيرة من الطلبات الدفع فيها عند الاستلام (COD).
> **المبدأ الأساسي:** كل بيانات الطلب (العميل، العنوان، المنتجات، مبلغ التحصيل، سجل الحالات) محفوظة في **قاعدة بياناتنا**. شركة الشحن مجرد backend تنفيذ: ننشئ عندها الشحنة، ونأخذ منها الـ AWB، ونطلب الاستلام، ونستقبل منها تحديثات الحالة وتقارير تسوية التحصيل.

**ملاحظات على المنهجية**

- معظم المعلومات جاءت من نتائج محركات البحث. معظم مواقع الشركات نفسها لم يكن فتحها متاحًا من بيئة البحث، لأنها خارج النطاقات المسموح بها، ومنها `docs.bosta.co` و`bosta.freshdesk.com` و`egrow.com`.
- مصدرين بس اتقروا بالكامل من GitHub: مستودع توثيق **ShipBlu** الرسمي، وهو محدّث في 14 ديسمبر 2026، و**Bosta Node.js SDK** الرسمي.
- أي معلومة لم نتحقق منها من مصدر رسمي مكتوب جنبها **«غير مؤكد»**.
- الأسعار المذكورة **استرشادية** فقط، وكل الشركات تقريبًا تسعّر بعقد خاص بكل تاجر.
- لم نخترع أي endpoint. لو التوثيق غير منشور، كتبنا «API متاح عند الطلب».

---

## 1. ملخص تنفيذي

- **أفضل توثيق API منشور في السوق حاليًا عند ShipBlu وBosta.**
  - **ShipBlu** عندها:
    - sandbox كامل وSwagger.
    - `Idempotency-Key` على إنشاء الطلب.
    - endpoint لتسعير الشحنة قبل إنشائها.
    - تقسيم جغرافي (محافظة ← مدينة ← منطقة) عبر الـ API.
    - Webhooks مع delivery log.
  - **Bosta** عندها:
    - API v2 موثّق وبيئة staging.
    - Webhooks على كل تغيير حالة.
    - أنواع طلبات Exchange وCustomer Return Pickup، وهي مهمة جدًا لاستبدال المقاسات في التيشيرتات.
    - طباعة AWB جماعية بصيغة PDF.
- **Aramex** عندها Shipping Services API قديم وموثّق في PDF (طابع XML/SOAP). مناسبة كخيار ثالث أو للشحنات الخاصة. لم نتحقق من وجود Webhooks.
- **Mylerz وJ&T Egypt وTurbo وSprint**: عندها plugins لـ Shopify/WooCommerce، فالـ API موجود فعلًا، لكن **التوثيق غير منشور** ويُطلب من فريق المبيعات أو الدعم الفني.
- **البريد المصري**: لم نجد له API عام لإنشاء الشحنات للتجار (غير مؤكد).
- **الشركات المتوقفة**:
  - **Fetchr**: متوقفة عن العمل.
  - **R2S**: فيه تضارب بين المصادر، وأحدها يقول إنها خرجت من السوق في أواخر 2023.
- **التوصية:**
  - **Bosta أساسي** و**ShipBlu ثانوي**، والاتنين خلف طبقة **Shipping Adapter** موحدة. التفاصيل في القسم 4.

---

## 2. تفاصيل كل شركة

### 2.1 Bosta (بوسطة)

| البند | التفاصيل |
|---|---|
| **API** | REST. الإصدار الحالي v2 على `https://app.bosta.co/api/v2`. التوثيق على `docs.bosta.co` ومرجع API على `docs.bosta.co/api/` [B1][B2] |
| **المصادقة** | API Key في header اسمه `Authorization`. يُنشأ من Dashboard ← Settings ← API Integration، ويمكن إعطاؤه صلاحيات كاملة أو محدودة [B3][B4] |
| **Sandbox** | بيئة staging على `https://stg-app.bosta.co`، وفيها Swagger على `/docs`، حسب الـ SDK الرسمي [B5][B6] |
| **إنشاء شحنة** | `POST /deliveries?apiVersion=1`، وللإنشاء الجماعي `/deliveries/bulk`. أنواع الطلب: `10` Deliver، `15` Cash Collection، `25` CRP (استرجاع من العميل)، `30` Exchange [B7]. حقل `cod` لمبلغ التحصيل، و`businessReference` لرقم طلبنا [B7][B8] |
| **AWB / Label** | `POST /deliveries/mass-awb` بأرقام التتبع أو الـ IDs، ومعاها `requestedAwbType` = A4 أو A6. لو 50 بوليصة أو أقل يرجع PDF بصيغة base64، وأكتر من كده يتبعت على الإيميل. طلبات CRP وCash Collection لا تُطبع لها بوليصة [B9] |
| **طلب Pickup** | قسم Pickup Requests وPickup Locations في الـ API [B2]. الـ SDK القديم (v0) فيه `POST pickups` بمواعيد 10–13 و13–16 [B5] |
| **التتبع** | `GET deliveries/{trackingNumber}/tracking` في الـ SDK (v0) [B5]. مسارات v2 الدقيقة في مرجع الـ API (غير مؤكد) |
| **Webhooks** | نعم. Bosta تبعت POST مع كل تغيير حالة، **ولا تبعت عند الإنشاء**. الـ URL يُضبط من الـ Dashboard، ويمكن إضافة header مخصص للتحقق (مثل `Authorization`). الـ payload فيه `_id` و`trackingNumber` و`state` (رقم) و`type` و`timeStamp` و`exceptionReason` و`exceptionCode` و`businessReference`. **لا يوجد توقيع HMAC موثّق** [B8] |
| **COD والتسوية** | التحصيل يدخل المحفظة يوميًا والرسوم تُخصم يوميًا. عدد مرات التحويل يتحدد بحجم الطلبات الشهري: من 10 إلى 300 طلب في الشهر يكون التحويل يومين في الأسبوع (الاثنين والأربعاء). الشرائح الأعلى تحويلها 3 ثم 5 مرات أسبوعيًا [B10]. تطبيق Shopify يعلن عن «تحويل التحصيل في اليوم التالي»، وهذا ادعاء تسويقي وغير مؤكد لكل الخطط [B11] |
| **مرتجع واستبدال** | نعم، عن طريق CRP وExchange وRTO [B7][B5] |
| **إلغاء** | `DELETE deliveries/{id}` (terminate) في الـ SDK [B5] |
| **تسعير عبر API** | فيه قسم Pricing في مرجع الـ API، لكن شكل الطلب والرد غير مؤكد [B2] |
| **المدن والمناطق** | `GET cities` و`GET zones?cityId=` في الـ SDK [B5]. وفيه قسم city في v2 [B2] |
| **التغطية وزمن التوصيل** | كل المحافظات حسب إعلان Wuilt في 2025 [B12]. في فبراير 2026 أعلنت شراكة مع SuperJet للتوصيل في نفس اليوم بين المحافظات [B13]. لا يوجد SLA منشور للتجار، والمعروف تسويقيًا «توصيل في اليوم التالي» داخل القاهرة الكبرى (غير مؤكد كالتزام تعاقدي) |
| **الأسعار** | **غير منشورة رسميًا**، والتسعير بعقد. الرسوم تختلف حسب حجم الطرد ونوع الطلب ومدينة التسليم [B10]. فواتير تطبيق Shopify بالدولار [B11] |
| **Plugins** | Shopify (bosta Shipping وBosta Fulfillment)، وWooCommerce (Bosta WooCommerce)، وOdoo بواسطة مطورين خارجيين [B11][B14][B15] |
| **متطلبات التعاقد** | لم نجد شرطًا منشورًا للسجل التجاري أو البطاقة الضريبية (غير مؤكد). Wuilt تذكر أنه «لا عقود ولا حد أدنى» عند الربط من خلالها [B12] |
| **سلبيات** | تقييم تطبيق Shopify ضعيف (1.7 من 5 تقييمات) بسبب شكاوى من خدمة العملاء وأخطاء في مزامنة الحالة [B16]. عينة التقييمات صغيرة، ولم نجد مصدرًا موثوقًا عن تأخير التحويلات |

### 2.2 ShipBlu (شيب بلو)

| البند | التفاصيل |
|---|---|
| **API** | REST/JSON. الإنتاج على `https://api.shipblu.com/api/v1`، والـ sandbox على `https://api.staging.shipblu.com/api/v1`، وSwagger على `https://api.staging.shipblu.com/docs/`. التوثيق على `docs.shipblu.com` ومستودعه على GitHub (آخر تحديث 14 ديسمبر 2026) [S1] |
| **المصادقة** | header بالشكل `Authorization: Api-Key <KEY>`. مفتاح واحد لكل حساب بصلاحيات كاملة [S2] |
| **Sandbox** | نعم. حساب منفصل على `merchant.staging.shipblu.com`، ورمز SMS عند التسجيل يُقبل أيًا كان [S2] |
| **إنشاء شحنة** | `POST delivery-orders/`، ويدعم `Idempotency-Key` (UUID صالح 24 ساعة). الحقول: `customer.address.line_1/line_2/line_3/zone/google_maps_link`، و`packages` من 1 إلى 4 طرود بمقاس فلاير من 1 إلى 4، و`cash_amount`، و`merchant_order_reference`، و`is_customer_allowed_to_open_packages` [S3][S2] |
| **AWB / Label** | `GET delivery-orders/<id>/shipping-label/`، وللمجموعات `GET orders/shipping-label/?tracking_numbers=A,B&type=pdf` [S4] |
| **طلب Pickup** | `POST delivery-orders/request-pickup/?tracking_numbers=A,B`، أو بدون أرقام لكل الطلبات اللي حالتها `created` [S4] |
| **التتبع** | `GET delivery-orders/<id>/` (فيه `tracking_events`)، و`GET tracking/?order=<id>` [S4][S5] |
| **Webhooks** | نعم، وتُدار عبر API (`webhooks/`) أو من لوحة التحكم. الـ payload: `timestamp` و`tracking_number` و`merchant_order_reference` و`status` و`customer` و`message`. **بدون توقيع**، والتحقق يكون بـ header سري نحدده نحن. الرد مطلوب خلال 10 ثوانٍ. **لا تُعاد المحاولة بعد timeout أو رد خطأ**، فلازم sync يومي كشبكة أمان. التحديثات ممكن توصل بترتيب مختلف أو مكررة [S6] |
| **COD والتسوية** | `cash_amount` بالجنيه. فيه حدث `cod_deposited` عند إيداع التحصيل. صفحة «Finances» فيها رصيد وموعد التحويل القادم، و«Instant Payout» للطلبات قبل الظهر [S5][S7]. دورة التحويل والرسوم في مقال دعم منفصل لم نقرأ نصه، فدورية التحويل غير مؤكدة [S8] |
| **مرتجع واستبدال** | `returns/` و`exchanges/` و`/api/v2/exchanges/` و`cash-collections/` [S4] |
| **إلغاء** | `POST tracking/` بحالة `cancelled`، ومسموح فقط قبل `picked_up` [S5] |
| **تسعير عبر API** | نعم: `POST pricing/orders/delivery/` يرجع subtotal وVAT وtotal [S3] |
| **المدن والمناطق** | `governorates/` ← `governorates/<id>/cities/` ← `cities/<id>/zones/`، والأسماء عربي وإنجليزي [S3] |
| **التغطية وزمن التوصيل** | «كل المدن الرئيسية في مصر»، والخدمة من overnight إلى 3 أيام [S9]. التغطية الكاملة بالمحافظات غير مؤكدة، وتُعرف من endpoint المحافظات |
| **الأسعار** | بعقد، والفواتير بالدولار حسب Shopify [S10]. مثال التوثيق 60 جنيه + VAT، وهو مثال توضيحي وليس سعرًا [S3] |
| **Plugins** | Shopify [S10]، وREST API للمتاجر المخصصة [S9] |
| **ملاحظة مهمة لمنتجنا** | التسعير بمقاسات الفلاير (25×35 حتى 50×60 سم) **مناسب جدًا للتيشيرتات** [S3] |

### 2.3 Aramex (أرامكس — الشحن المحلي داخل مصر)

| البند | التفاصيل |
|---|---|
| **API** | Shipping Services API موثّق في PDF، وبنيته XML (طابع SOAP/WCF)، وفيه روابط testing وlive [A1][A2]. صفحة المطورين لمصر تذكر إنشاء الشحنات وطباعة البوالص وطلب الـ pickup [A3] |
| **المصادقة** | ClientInfo (UserName/Password/AccountNumber/AccountPin/AccountEntity) داخل الطلب. هذا معروف من نمط Aramex، **غير مؤكد** من مصدر قرأناه |
| **Sandbox** | يوجد testing URL حسب الدليل [A2] |
| **الإمكانيات** | إنشاء شحنة، وطباعة بوليصة، وPickup Creation، وSchedule Delivery [A2][A3]. التتبع عبر Tracking API منفصل (غير مؤكد التفاصيل) |
| **Webhooks** | **غير مؤكد**، ولم نجد push webhooks في المصادر. الأرجح الاعتماد على polling |
| **COD** | Aramex تقدم خدمة التحصيل عند الاستلام عمومًا [A4]. نقاط الاستلام (lockers) قد لا تدعم COD، كما في تجربة IKEA مصر [A5]. دورة التسوية في مصر غير مؤكدة |
| **السوق** | تحليل من 2022 يقول إن Aramex تتصدر الـ last-mile في مصر بأحجام تزيد على ضعف Mylerz وBosta وR2S مجتمعين [A6] |
| **الأسعار** | مصدر قديم غير مؤرخ: 35 جنيه لأول نصف كيلو داخل القاهرة. **قديم جدًا، لا يُعتمد عليه** [P1] |

### 2.4 Mylerz (مايلرز)

| البند | التفاصيل |
|---|---|
| **API** | موجود، وعنوانه لمصر حسب plugin ووردبريس الرسمي هو `https://integration.mylerz.net` [M1]. **التوثيق غير منشور، API متاح عند الطلب** |
| **الإمكانيات** | من الـ plugins: إنشاء pickup order، وطباعة AWB، وأرقام تتبع تلقائية، وتحويل الطلب لـ fulfilled [M1][M2] |
| **Webhooks / COD / تسعير** | غير مؤكد |
| **التغطية** | 26 hub على مستوى الجمهورية، وتوسعات في شرم الشيخ والصعيد (يوليو 2026) [M3]. تقدم fulfillment وlast-mile وcross-border [M3] |
| **Plugins** | WooCommerce رسمي [M1]، وShopify من تطوير Nerds Arena (2.1 من 3 تقييمات) [M2] |
| **سلبيات** | مراجعات plugin ووردبريس فيها شكاوى «Error Adding Pickup Order» وأخطاء كثيرة [M1] |
| **مؤشرات** | المؤسس صرّح في 2021 أن نسبة نجاح توصيل COD تزيد على 90%، مقابل 82–84% متوسط السوق. **رقم ذاتي وقديم** [M4] |

### 2.5 J&T Express Egypt

| البند | التفاصيل |
|---|---|
| **API** | **غير منشور، متاح عند الطلب**. يوجد wrapper مجتمعي غير رسمي على Packagist (`noouh/jt-shipping-api`) [J1] |
| **التغطية** | أطلقت الشبكة في يونيو 2022: مركز فرز و10 مراكز توزيع تغطي كل المحافظات عدا منطقة شمال سيناء العسكرية [J2] |
| **Plugins** | تطبيق Shopify رسمي من J&T Express Egypt LLC (سبتمبر 2023). خصائصه: إنشاء طلب، واستلام من الباب، وتتبع، و**مرتجع واستبدال**، وإعادة جدولة بالـ SMS. تقييمه 1.0 من تقييم واحد [J3] |
| **Webhooks / COD / أسعار** | غير مؤكد. مزودو التتبع (TrackingMore) يقدمون webhooks تتبع خاصة بهم، وليست من J&T نفسها [J4] |

### 2.6 Turbo (تيربو — turbo-eg)

| البند | التفاصيل |
|---|---|
| **API** | «External API» على `backoffice.turbo-eg.com/external-api`، بمفتاح authentication key وclient code، وفيه `POST /add-order` و`/get-status` و`/search-order`. **المصدر wrapper مجتمعي غير رسمي، فالتفاصيل غير مؤكدة** [T1]. التوثيق الرسمي غير منشور |
| **Plugins** | WooCommerce [T2]، وShopify (نوفمبر 2025، «Egypt Only») [T3] |
| **التغطية** | الشركة تذكر 70 فرعًا في مصر [T4] |
| **Webhooks / COD / أسعار** | غير مؤكد |

### 2.7 Sprint (سبرنت — sprint.xyz)

- شركة last-mile في القاهرة تأسست في 2019، وتخدم التجار الصغار [SP1].
- **التغطية:** 26 محافظة حسب مصدر عمره عدة سنوات [SP2].
- **الخدمات:** توصيل في نفس اليوم، ومرتجع واستبدال، وتحصيل [SP3].
- **Plugins:** تطبيق Shopify «Sprint Logistics» لإنشاء البوالص وجدولة الـ pickup [SP4].
- **API:** **غير منشور**. معظم المصادر من 2019 إلى 2021، **وحالة الشركة التشغيلية الحالية غير مؤكدة**.

### 2.8 Khazenly (خزنلي — Fulfillment)

- منصة تخزين وfulfillment رقمية تأسست في 2021، وعندها شراكة مع Paymob [K1].
- **Plugins:** تطبيق Shopify (يونيو 2025) لسحب الطلبات تلقائيًا ومزامنة المخزون والحالات [K2].
- **API:** لم نجد API عام، فهو **متاح عند الطلب** (غير مؤكد).
- **ملاءمتها لنا:** ضعيفة في البداية، لأن منتجنا مطبوع حسب الطلب ولا يوجد مخزون منتج نهائي. قد تفيد لاحقًا لتخزين التيشيرتات الخام أو التصاميم الجاهزة الأكثر مبيعًا.

### 2.9 البريد المصري (Egypt Post)

- لم نجد API رسمي لإنشاء شحنات التجار.
- مطور واحد يذكر أن البريد **لا يوفر create-shipment API عام**، وأن التجار يستخدمون تطبيق «وصّلها» [EP1]. هذه معلومة **غير مؤكدة** رسميًا.
- التتبع متاح عبر مجمّعات مثل AfterShip وTrackingMore [EP2].

### 2.10 المجمّعات (Aggregators) ومنصات متعددة الشركات

| المنصة | الوصف | API |
|---|---|---|
| **Fincart** | منصة شحن مصرية فيها أكثر من 25 إلى 40 شركة شحن، مع تسوية COD وتمويل قصير الأجل. جمعت 2.8 مليون دولار في يوليو 2026 [AG1][AG2] | تطبيق Shopify موجود، والـ API العام غير مؤكد |
| **SIDEUP (VOO سابقًا)** | مجمّع توصيل في القاهرة، يقبل التجار من 50 طلبًا شهريًا [AG3] | يذكر وجود API (غير مؤكد التفاصيل) |
| **eGrow / EasyOrders** | ربط Aramex وBosta وR2S مع توجيه الطلب بقواعد (الوزن وأداء كل منطقة) وتسوية COD [AG4] | تكامل جاهز وليس API لنا |
| **Shipsy / Shipox / ClickPost** | منصات إدارة شحن عامة. لم نجد ما يثبت تكاملها مع Bosta أو Mylerz [AG5] | — |
| **Filtareeq** | منصة تجمع Aramex وDHL وMylerz [AG6] | غير مؤكد |

> **رأينا:** المجمّع يوفر وقت التطوير، لكنه **يضيف وسيطًا بين بياناتنا والناقل** ويأخذ هامشًا، وهذا يتعارض مع هدف «البيانات كلها عندنا». نفضّل تكاملًا مباشرًا مع شركتين، ونبقي Fincart كخيار احتياطي لتغطية المحافظات البعيدة.

### 2.11 التوصيل الفوري (On-demand)

- **Uber Direct:** لم نجد ما يثبت وجوده في مصر. **غير مؤكد، والأرجح غير متاح.**
  - Uber أطلقت «Uber Connect» في مصر كخدمة للمستهلكين داخل التطبيق، وليست API للتجار [OD1].
- **Mrsool (مرسول):** يعمل في مصر منذ 2019 كتطبيق للمستهلكين [OD2]. لم نجد API للتجار.
- **Talabat:** لم نجد API توصيل عام للتجار من خارج المطاعم والمتاجر المسجلة عندهم (غير مؤكد).
- **الخلاصة:** التوصيل الفوري ليس أولوية لمنتج مطبوع حسب الطلب، لأن الإنتاج نفسه يأخذ يومًا أو أكثر.

### 2.12 شركات متوقفة أو غير واضحة الحالة

- **Fetchr:** متوقفة عن العمل. CB Insights تصنفها «dead»، وكانت معرضة للتصفية منذ 2021 [D1][D2].
- **R2S Logistics:** المصادر متضاربة:
  - ملف شركة يقول إنها أنهت عملياتها في أواخر 2023 بخروج استراتيجي [D3].
  - دليل eGrow من 2026 ما زال يدرجها [AG4].
  - **لا نوصي بها قبل التأكد من أنها ما زالت تعمل.**

---

## 3. جدول المقارنة

| الشركة | API موثّق علنًا | Sandbox | Webhooks | تسعير عبر API | Pickup عبر API | AWB PDF | مرتجع/استبدال | COD | التغطية | Plugins |
|---|---|---|---|---|---|---|---|---|---|---|
| **Bosta** | ✅ REST v2 | ✅ staging | ✅ (header ثابت) | ✅ قسم Pricing (التفاصيل غير مؤكدة) | ✅ | ✅ A4/A6 | ✅ Exchange/CRP/RTO | ✅ تحويل 2–5 مرات أسبوعيًا حسب الحجم | كل المحافظات | Shopify، Woo، Odoo |
| **ShipBlu** | ✅ REST v1 + Swagger | ✅ | ✅ (header ثابت + log) | ✅ | ✅ | ✅ | ✅ | ✅ + Instant Payout | المدن الرئيسية | Shopify |
| **Aramex** | ✅ PDF (XML) | ✅ test URL | غير مؤكد | غير مؤكد في مصر | ✅ | ✅ | غير مؤكد | ✅ عمومًا | كل الجمهورية | — |
| **Mylerz** | ❌ عند الطلب | غير مؤكد | غير مؤكد | غير مؤكد | ✅ (من الـ plugin) | ✅ | غير مؤكد | ✅ | 26 hub | Shopify، Woo |
| **J&T Egypt** | ❌ عند الطلب | غير مؤكد | غير مؤكد | غير مؤكد | ✅ (من التطبيق) | غير مؤكد | ✅ | غير مؤكد | كل المحافظات عدا شمال سيناء | Shopify |
| **Turbo** | ❌ (wrapper غير رسمي) | غير مؤكد | غير مؤكد | غير مؤكد | غير مؤكد | غير مؤكد | غير مؤكد | غير مؤكد | 70 فرعًا | Shopify، Woo |
| **Sprint** | ❌ | — | — | — | ✅ (من التطبيق) | ✅ | ✅ | ✅ | 26 محافظة (قديم) | Shopify |
| **Khazenly** | ❌ | — | — | — | — | — | — | — | Fulfillment | Shopify |
| **Egypt Post** | ❌ | — | — | — | — | — | — | — | كل الجمهورية | — |
| **Fincart** (مجمّع) | غير مؤكد | — | — | — | — | — | — | ✅ تسوية | أكثر من 25 ناقلًا | Shopify |

---

## 4. التوصية

### الأساسي: **Bosta**

- **أكبر حجم وأوسع تغطية بين شركات التكنولوجيا المحلية:** كل المحافظات، وشراكة توصيل في نفس اليوم بين المحافظات (2026).
- **API v2 موثّق مع staging، وWebhooks على كل تغيير حالة.**
- **أنواع Exchange (30) وCRP (25) جاهزة.** دي ضرورية لاستبدال المقاسات في التيشيرتات بدون إنشاء شحنتين منفصلتين.
- **دورة تحويل COD واضحة ومرتبطة بالحجم،** وطباعة بوالص جماعية.

### الثانوي: **ShipBlu**

- **أنضج API في السوق:**
  - `Idempotency-Key`.
  - تسعير لحظي عبر `pricing/` لعرض سعر الشحن في الـ checkout.
  - تقسيم جغرافي (محافظة ← مدينة ← منطقة) ممتاز لبناء نموذج العنوان.
  - delivery log للـ webhooks.
  - توثيق محدّث في ديسمبر 2026.
- **التسعير بمقاسات الفلاير** يناسب التيشيرتات مباشرة.
- **مفيدة كـ fallback** لو Bosta رفضت شحنة أو حصل ضغط تشغيلي، وفي توزيع A/B على مستوى المنطقة لقياس نسبة التسليم الفعلية.

### لاحقًا

- **Aramex** للمحافظات البعيدة أو الشحنات المؤمّنة.
- **J&T / Mylerz** بعد الحصول على توثيق الـ API ومقارنة العروض.
- **Fincart** كخيار سريع لو احتجنا تغطية أوسع بدون تكاملات جديدة.

> **شرط قبل القرار النهائي:** طلب عرض أسعار مكتوب من Bosta وShipBlu للقاهرة والجيزة والإسكندرية، لفلاير متوسط ومبلغ COD حوالي 450 جنيه، وتشغيل pilot لمدة أسبوعين على 100 طلب لكل شركة لقياس نسبة التسليم والمرتجعات.

---

## 5. معمارية التكامل

### 5.1 المبدأ

```
[PWA Checkout] → [Orders Service (DB لدينا)] → [Shipping Service]
                                                  ├── CarrierRouter (يختار الناقل حسب المنطقة/السعر/الأداء)
                                                  ├── BostaAdapter
                                                  ├── ShipBluAdapter
                                                  └── (AramexAdapter, JntAdapter… لاحقًا)
[Carrier Webhooks] → /webhooks/shipping/:carrier → verify → store raw event → queue → normalize → update shipment
[Cron jobs] → polling sync يومي + COD reconciliation
```

- الطلب يُحفظ كاملًا عندنا قبل أي اتصال بالناقل.
- الناقل يرجع لنا فقط `carrier_shipment_id` و`tracking_number` والبوليصة.
- كل الحالات الخام تُحفظ في `shipment_events.raw_payload`، فالتاريخ الكامل عندنا حتى لو غيّرنا الناقل.

### 5.2 واجهة الـ Shipping Adapter (TypeScript)

```ts
export type UnifiedStatus =
  | 'CREATED' | 'PICKUP_SCHEDULED' | 'PICKED_UP' | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'FAILED_ATTEMPT'
  | 'RETURNING' | 'RETURNED' | 'CANCELLED';

export type CarrierCode = 'bosta' | 'shipblu' | 'aramex' | 'jnt' | 'mylerz';

export interface EgyptAddress {
  governorateId: string;     // معرّفنا الداخلي
  cityId: string;
  areaId?: string;           // الحي/المنطقة
  street: string;
  building: string;
  floor?: string;
  apartment?: string;
  landmark?: string;
  lat?: number; lng?: number;
  googleMapsUrl?: string;
}

export interface Recipient {
  fullName: string;
  phone: string;             // E.164 ‎+2010xxxxxxxx
  secondaryPhone?: string;
  email?: string;
}

export interface ShipmentRequest {
  orderId: string;           // معرّفنا (يُرسل كـ businessReference / merchant_order_reference)
  idempotencyKey: string;    // UUID ثابت لكل محاولة إنشاء لنفس الشحنة
  type: 'DELIVERY' | 'EXCHANGE' | 'RETURN_PICKUP' | 'CASH_COLLECTION';
  recipient: Recipient;
  address: EgyptAddress;
  parcels: { sizeCode: 'S' | 'M' | 'L' | 'XL'; weightKg?: number; description: string }[];
  itemsCount: number;
  codAmountEgp: number;      // 0 للمدفوع مسبقًا
  declaredValueEgp?: number;
  allowOpenPackage: boolean;
  notes?: string;
  pickupLocationId?: string;
  relatedShipmentId?: string; // للاستبدال/المرتجع
}

export interface ShipmentResult {
  carrier: CarrierCode;
  carrierShipmentId: string;
  trackingNumber: string;
  carrierStatusRaw: string;
  status: UnifiedStatus;
  estimatedDeliveryDate?: string;
  rawResponse: unknown;
}

export interface QuoteRequest {
  toGovernorateId: string; toCityId?: string;
  parcels: ShipmentRequest['parcels'];
  codAmountEgp: number; declaredValueEgp?: number;
  type: ShipmentRequest['type'];
}
export interface Quote { carrier: CarrierCode; totalEgp: number; vatEgp?: number; breakdown?: Record<string, number>; etaDays?: [number, number] }

export interface TrackingEvent {
  carrierStatusRaw: string;
  status: UnifiedStatus;
  occurredAt: string;        // ISO
  reasonCode?: string;       // exceptionCode / NDR
  reasonText?: string;
  location?: string;
}

export interface WebhookRequest { headers: Record<string, string>; rawBody: string; }

export interface ShippingAdapter {
  readonly carrier: CarrierCode;
  quote(req: QuoteRequest): Promise<Quote>;
  createShipment(req: ShipmentRequest): Promise<ShipmentResult>;
  getLabel(trackingNumbers: string[], format?: 'A4' | 'A6'): Promise<{ pdf: Buffer } | { deliveredByEmail: true }>;
  requestPickup(input: { trackingNumbers?: string[]; pickupLocationId: string; date: string; slot?: string }): Promise<{ pickupId: string }>;
  track(trackingNumber: string): Promise<TrackingEvent[]>;
  cancel(carrierShipmentId: string): Promise<{ cancelled: boolean; reason?: string }>;
  /** يتحقق من الـ secret header ويحوّل الـ payload لأحداث موحدة. لا يكتب في DB. */
  handleWebhook(req: WebhookRequest): Promise<{ trackingNumber: string; orderRef?: string; events: TrackingEvent[]; dedupeKey: string }>;
  /** مزامنة الجغرافيا (محافظات/مدن/مناطق) لجدول الـ mapping */
  syncGeography?(): Promise<CarrierZone[]>;
}

export interface CarrierZone { carrier: CarrierCode; carrierGovId: string; carrierCityId?: string; carrierZoneId?: string; nameAr: string; nameEn: string; }
```

**ربط الواجهة بكل ناقل:**

- **Bosta:**
  - `createShipment`: `POST /deliveries?apiVersion=1` بالنوع 10 أو 15 أو 25 أو 30.
  - `getLabel`: `POST /deliveries/mass-awb`.
  - `cancel`: terminate.
- **ShipBlu:**
  - `quote`: `POST pricing/orders/<type>/`.
  - `createShipment`: `POST delivery-orders/` مع `Idempotency-Key`.
  - `requestPickup`: `POST delivery-orders/request-pickup/`.
  - `cancel`: `POST tracking/` بحالة `cancelled`.

### 5.3 نموذج البيانات

| الجدول | الحقول الأساسية |
|---|---|
| `orders` | `id`, `customer_id`, `status`, `payment_method` (COD/CARD/WALLET), `subtotal`, `shipping_fee`, `cod_amount`, `currency`, `address_id`, `created_at` |
| `order_items` | `id`, `order_id`, `product_id`, `design_id`, `size`, `color`, `qty`, `unit_price`, `print_file_url` |
| `addresses` | `id`, `customer_id`, `governorate_id`, `city_id`, `area_id`, `street`, `building`, `floor`, `apartment`, `landmark`, `lat`, `lng`, `google_maps_url`, `phone`, `secondary_phone`, `recipient_name`, `verified_at` |
| `geo_governorates` / `geo_cities` / `geo_areas` | تقسيمنا الداخلي الموحد: `id`, `name_ar`, `name_en`, `parent_id` |
| `carrier_zone_map` | `carrier`, `our_governorate_id`, `our_city_id`, `our_area_id`, `carrier_gov_id`, `carrier_city_id`, `carrier_zone_id`, `is_serviceable`, `synced_at` |
| `shipments` | `id`, `order_id`, `carrier`, `type` (DELIVERY/EXCHANGE/RETURN/CASH_COLLECTION), `carrier_shipment_id`, `tracking_number`, `status` (unified), `carrier_status_raw`, `idempotency_key` (unique), `cod_amount`, `shipping_cost_quoted`, `shipping_cost_billed`, `label_url`, `pickup_id`, `attempts_count`, `parent_shipment_id`, `created_at`, `delivered_at`, `returned_at` |
| `shipment_events` | `id`, `shipment_id`, `unified_status`, `carrier_status_raw`, `reason_code`, `reason_text`, `occurred_at`, `received_at`, `source` (WEBHOOK/POLL/MANUAL), `dedupe_key` (unique), `raw_payload` (jsonb) |
| `webhook_inbox` | `id`, `carrier`, `headers`, `raw_body`, `received_at`, `verified`, `processed_at`, `error` |
| `pickups` | `id`, `carrier`, `carrier_pickup_id`, `location_id`, `scheduled_date`, `slot`, `status` |
| `cod_settlements` | `id`, `carrier`, `carrier_settlement_ref`, `period_from`, `period_to`, `gross_collected`, `fees`, `vat`, `net_transferred`, `transferred_at`, `bank_ref`, `status` (PENDING/MATCHED/DISPUTED) |
| `cod_settlement_lines` | `settlement_id`, `shipment_id`, `tracking_number`, `cod_collected`, `shipping_fee`, `other_fees`, `match_status`, `diff_amount` |
| `carrier_accounts` | `carrier`, `env` (sandbox/prod), `api_key_ref` (في Secret Manager)، `webhook_secret_ref`, `pickup_location_ids` |

### 5.4 توحيد الحالات (Status Mapping)

**Bosta** (أرقام `state` من توثيق الـ webhook [B8]، ونصوص الحالات من الـ SDK [B5]):

| Bosta | الحالة الموحدة |
|---|---|
| 10 Pickup requested / New | `PICKUP_SCHEDULED` (قبلها عندنا `CREATED` لحظة نجاح الإنشاء، لأن Bosta لا تبعت webhook عند الإنشاء) |
| 21 Picked up from business | `PICKED_UP` |
| 24 Received at warehouse | `IN_TRANSIT` |
| 30 In transit between hubs | `IN_TRANSIT` |
| 41 | **معناه يختلف حسب نوع الطلب**، ويُفسَّر مع `type`. غالبًا Out for delivery لطلبات التوصيل (غير مؤكد) |
| «Delivering» / «Arrived at customer» (نصوص الـ SDK) | `OUT_FOR_DELIVERY` |
| 45 Delivered | `DELIVERED` |
| 47 Exception (مع `exceptionCode`) | `FAILED_ATTEMPT` |
| 46 Returned to business | `RETURNED` |
| 60 Returned to stock | `RETURNED` |
| 48 Terminated / 49 Canceled | `CANCELLED` |
| 100 Lost / 101 Damaged | `FAILED_ATTEMPT` + علم `incident` = LOST/DAMAGED (حالة نهائية تحتاج تعويضًا) |
| 103 Awaiting your action / 105 On hold | الحالة الموحدة لا تتغير + تنبيه لفريق العمليات |
| RTO أثناء الرجوع (نوع 20) | `RETURNING` |

**ShipBlu** (قيم `status` [S5]):

| ShipBlu | الحالة الموحدة |
|---|---|
| `created` | `CREATED` |
| `pickup_requested`, `out_for_pickup`, `pickup_rescheduled` | `PICKUP_SCHEDULED` |
| `picked_up` | `PICKED_UP` |
| `in_transit`, `en_route`, `ops_delay`, `in_processing` | `IN_TRANSIT` |
| `out_for_delivery` | `OUT_FOR_DELIVERY` |
| `delivery_attempted` (السبب في `message`) | `FAILED_ATTEMPT` |
| `delivered` | `DELIVERED` |
| `return_to_origin`, `out_for_return`, `return_attempted`, `return_postponed` | `RETURNING` |
| `returned`, `returned_to_origin` | `RETURNED` |
| `cancelled` | `CANCELLED` |
| `damaged`, `lost`, `forfeited` | `FAILED_ATTEMPT` + `incident` (نهائي) |
| `cod_change`, `cod_deposited` | لا يغيّر الحالة: يحدّث `cod_amount` أو يُستخدم في التسوية |

**Aramex / Mylerz / J&T / Turbo:** قائمة أكواد الحالات **غير مؤكدة**. يُطلب جدول الأكواد الرسمي من كل شركة، ويُملأ جدول `carrier_status_map(carrier, raw_code, unified_status, is_terminal)` في قاعدة البيانات بدل كتابته في الكود.

**قواعد عامة للتوحيد:**

- لكل حالة **ترتيب** (rank). لا نرجع لحالة أقل إلا في الانتقال المسموح `FAILED_ATTEMPT → OUT_FOR_DELIVERY`.
- الحالات النهائية (`DELIVERED` و`RETURNED` و`CANCELLED`) لا تتغير إلا بتدخل يدوي.
- الهدف من القاعدتين: التعامل مع الـ webhooks اللي توصل بترتيب مختلف، وهو سلوك موثّق عند ShipBlu [S6].

### 5.5 أمان الـ Webhooks

- **لا Bosta ولا ShipBlu توقّع الطلبات بـ HMAC.** الاتنين يسمحوا بـ **header سري مخصص** [B8][S6]. لذلك:
  1. نولّد secret عشوائي (32 بايت أو أكثر) لكل ناقل ولكل بيئة، ونحفظه في Secret Manager.
  2. نضيفه كـ header، مثلًا `X-Lotus-Webhook-Token`.
  3. نقارنه بمقارنة ثابتة الزمن (constant-time).
  4. نستخدم endpoint مختلف لكل ناقل، وفيه جزء عشوائي في المسار: `/webhooks/shipping/bosta/<random-path-id>`.
  5. HTTPS فقط، وrate limit على الـ endpoint، وتسجيل IP المصدر. نطلب من كل ناقل قائمة IPs ثابتة لو متاحة.
  6. **قبل أي إجراء حساس نتحقق من الحالة بـ API الناقل.** مثال الإجراءات الحساسة: تحديد الطلب كمدفوع عند `DELIVERED`، أو صرف مستحقات. هذه توصية ShipBlu نفسها [S6].
  7. نرد بـ `200` فورًا بعد حفظ الطلب الخام في `webhook_inbox`، والمعالجة تحصل في الخلفية. ShipBlu تتطلب الرد خلال 10 ثوانٍ.

### 5.6 الـ Idempotency وإعادة المحاولة

- **عند الإنشاء:**
  - `shipments.idempotency_key` UUID يُولَّد مرة واحدة لكل شحنة، ويبقى ثابتًا في كل المحاولات.
  - في ShipBlu يُرسل كـ `Idempotency-Key`، وفي Bosta يُرسل `businessReference` = `order_id`.
  - Bosta لا تذكر idempotency موثّقة، فقبل إعادة المحاولة نبحث عن الشحنة بالـ reference (غير مؤكد وجود فلتر بالـ reference في v2، **يُسأل عنه**).
- **إعادة المحاولة:** exponential backoff (1s ← 2s ← 4s … حتى 5 محاولات) لأخطاء 5xx و429 وأخطاء الشبكة فقط. أخطاء 4xx تتحول لمراجعة يدوية.
- **Outbox pattern:** إنشاء الشحنة يحصل من job يقرأ `shipments` اللي حالتها `PENDING_CARRIER`، وليس داخل request الـ checkout.
- **منع التكرار في الـ webhooks:** `dedupe_key = carrier + tracking_number + raw_status + occurred_at`، مع unique index.
- **شبكة الأمان (polling):** cron كل ساعتين للشحنات غير النهائية الأقدم من 6 ساعات بدون تحديث، وsync يومي كامل. هذا ضروري لأن ShipBlu لا تعيد إرسال الـ webhook الفاشل [S6].

### 5.7 تسوية مبالغ التحصيل (COD Reconciliation)

1. **عند `DELIVERED`:** نسجل `expected_cod = shipments.cod_amount`، ونحدّث رصيد «مستحق من الناقل».
2. **استيراد كشف التسوية:**
   - Bosta: كشف المحفظة والتحويلات من الـ Dashboard. الـ API الخاص به غير مؤكد ويُسأل عنه.
   - ShipBlu: صفحة Finances ثم تصدير، مع حدث `cod_deposited` لكل طلب [S5][S7].
   - يُحفظ الكشف في `cod_settlements` و`cod_settlement_lines`.
3. **المطابقة سطرًا بسطر** بالـ `tracking_number`، والنتيجة واحدة من:
   - `MATCHED`.
   - `AMOUNT_MISMATCH`: فرق في المبلغ أو تعديل COD (`cod_change`).
   - `MISSING_IN_SETTLEMENT`: تم التسليم ولم يُحوَّل خلال الدورة المتوقعة + هامش يومين.
   - `UNEXPECTED_LINE`.
4. **مطابقة الرسوم:** `shipping_cost_billed` مقابل `shipping_cost_quoted`، والفرق يُعلَّم للمراجعة.
5. **مطابقة البنك:** `net_transferred` مقابل الحركة البنكية الفعلية (`bank_ref`).
6. **لوحة للمالية:** إجمالي المستحق عند كل ناقل، وعمر المستحقات (aging)، والنزاعات المفتوحة.

### 5.8 التقاط العنوان المصري وربطه بأكواد الناقلين

**نموذج الإدخال في الـ PWA:**

1. **المحافظة**: قائمة منسدلة من `geo_governorates` (27 محافظة).
2. **المدينة / المركز**: قائمة منسدلة تعتمد على المحافظة.
3. **الحي / المنطقة**: قائمة منسدلة مع بحث، وخيار «أخرى» بنص حر.
4. **الشارع** (إجباري).
5. **رقم العمارة أو اسمها** (إجباري).
6. **الدور** و**الشقة** (إجباري ما لم يكن «فيلا/منزل مستقل»).
7. **علامة مميزة** (اختياري، لكن نشجع عليه).
8. **موقع على الخريطة** (اختياري، زر «حدد موقعي») يحفظ `lat/lng`.
9. **الموبايل** (إجباري):
   - تحقق بصيغة `^01[0125]\d{8}$` ثم تحويل إلى E.164.
   - **تأكيد OTP عبر SMS أو WhatsApp للطلبات الـ COD**، وده يقلل المرتجعات.
10. **موبايل بديل** (اختياري).

**الربط بأكواد الناقلين:**

- **تقسيمنا الداخلي هو المرجع.** جدول `carrier_zone_map` يربط كل منطقة عندنا بـ:
  - ShipBlu: `zone` id من `cities/<id>/zones/` [S3].
  - Bosta: `city` و`zone`/`district` من endpoints المدن والمناطق [B5][B2].
  - Aramex: City name / code حسب الدليل (غير مؤكد).
- **Job أسبوعي `syncGeography()`** يسحب جغرافيا كل ناقل، ويقترح مطابقة تلقائية بالاسم العربي والإنجليزي بعد normalization: حذف «ال»، وتوحيد «ة/ه» و«ى/ي»، وإزالة المسافات. الحالات غير المطابقة تُعرض على admin للمطابقة اليدوية.
- **التغطية عند الـ checkout:** لو المنطقة `is_serviceable = false` عند الناقل الأساسي، الـ CarrierRouter يختار الثانوي. ولو مش متغطية عند الاتنين، نعرض «التوصيل غير متاح حاليًا» قبل الدفع.
- **تحويل الحقول لكل ناقل:**
  - ShipBlu:
    - `line_1` = الشارع + رقم العمارة.
    - `line_2` = «عمارة X، دور Y، شقة Z» (إجباري، لا يُترك فارغًا) [S2].
    - `line_3` = العلامة المميزة.
    - `google_maps_link` أو lat/lng.
  - Bosta: `firstLine` و`secondLine` و`buildingNumber` و`floor` و`apartment` و`city` و`zone`/`district`. **أسماء الحقول بالضبط غير مؤكدة**، وتُراجع من مرجع API v2.

---

## 6. أسئلة لفرق المبيعات والدعم الفني

**أسئلة لكل الشركات:**

1. الأسعار المكتوبة للقاهرة والجيزة والإسكندرية والدلتا والصعيد لطرد فلاير وزنه حتى 1 كجم؟ رسوم الـ COD (نسبة أم مبلغ ثابت)؟ رسوم المرتجع والاستبدال والتأمين؟ هل الفاتورة بالجنيه أم بالدولار؟
2. SLA مكتوب لكل منطقة؟ عدد محاولات التسليم؟ مدة الاحتفاظ قبل الإرجاع؟ وكم نسبة التسليم الفعلية لطلبات COD عندكم؟
3. دورة تحويل الـ COD؟ وهل يوجد **API أو تقرير CSV آلي لكشف التسوية سطرًا بسطر**؟
4. هل الـ webhooks تدعم توقيع HMAC؟ هل فيه retry عند الفشل؟ وهل عندكم قائمة IPs ثابتة؟
5. حدود الطلبات (rate limits)؟ وهل يدعم الـ API الـ idempotency؟
6. مستندات التعاقد المطلوبة: سجل تجاري؟ بطاقة ضريبية؟ هل يوجد حساب للأفراد أو الشركات الناشئة قبل السجل؟
7. هل مسموح للعميل يفتح الطرد ويقيس قبل الدفع؟ وما تكلفة ذلك؟
8. هل تدعمون الدفع بالكارت أو المحفظة عند الباب؟
9. التعويض عن الفقد والتلف، وحدوده.

**Bosta:**

1. شكل ونتيجة endpoint التسعير في v2؟ وهل يوجد فلتر بحث بـ `businessReference`؟
2. معنى الحالة 41 لكل نوع طلب، والقائمة الكاملة لـ `exceptionCode`؟
3. هل يوجد API لكشف المحفظة والتحويلات؟
4. هل خدمة «next-day COD transfer» متاحة لحسابنا؟
5. هل يمكن الوصول لشبكة SuperJet same-day عبر الـ API؟

**ShipBlu:**

1. قائمة المحافظات والمناطق المغطاة فعليًا خارج المدن الرئيسية؟
2. تفاصيل دورة التحويل في مقال «Billing Days»؟
3. هل يمكن إضافة retry للـ webhooks اللي فشلت بسبب timeout؟
4. هل يوجد API للمالية (الرصيد والتحويلات)؟

**Aramex:**

1. هل يوجد REST/JSON حديث بدل الـ XML؟
2. هل توجد Webhooks أو push tracking لمصر؟
3. ما هي أكواد الحالات (UpdateCode)؟
4. أسعار الشحن المحلي في مصر للـ e-commerce مع COD؟

**Mylerz / J&T / Turbo / Sprint:**

1. نطلب توثيق الـ API الكامل وsandbox.
2. هل توجد Webhooks؟ وما جدول أكواد الحالات؟
3. هل فيه endpoint للتسعير؟
4. هل يوجد API للاستبدال والمرتجع؟
5. **(Sprint وR2S):** هل الشركة ما زالت تعمل بكامل طاقتها في 2026؟

**Fincart / SIDEUP:**

1. هل يوجد API عام يسمح لنا بإنشاء الشحنة واستقبال الـ webhooks بأنفسنا، مع بقاء كل البيانات عندنا؟
2. ما هامشكم فوق سعر الناقل؟

---

## 7. قائمة ما لم يمكن التحقق منه (غير مؤكد)

- مسارات v2 الدقيقة عند Bosta للتتبع والإلغاء والتسعير والمدن، وشكل الطلب والرد. المؤكد فقط: `/deliveries` و`/deliveries/bulk` و`/deliveries/mass-awb` ومسارات SDK v0.
- معنى الحالة 41 عند Bosta، والقائمة الكاملة لـ `exceptionCode`.
- مدى إتاحة تحويل COD في اليوم التالي عند Bosta لكل الخطط.
- دورة تحويل الـ COD عند ShipBlu، والتغطية الكاملة بالمحافظات.
- طريقة مصادقة Aramex وتفاصيل COD والـ webhooks في مصر، وأكواد الحالات.
- أي تفاصيل API لـ Mylerz وJ&T وTurbo وSprint (Webhooks وCOD والتسعير). المعلومات عن Turbo جاءت من wrapper غير رسمي.
- الحالة التشغيلية الحالية لـ R2S وSprint.
- وجود API عام عند Khazenly وFincart وSIDEUP.
- عدم وجود API للتجار عند البريد المصري (مصدر غير رسمي).
- عدم توفر Uber Direct وواجهات Mrsool وTalabat للتجار في مصر.
- كل الأسعار: لم نجد قائمة أسعار رسمية منشورة لأي شركة. الأرقام المتداولة (مثل 65–75 جنيه للقاهرة والجيزة في 2026 على مواقع غير معروفة الهوية) **لا تُنسب لأي شركة ولا يُعتمد عليها**.
- متطلبات التعاقد (السجل التجاري والبطاقة الضريبية) لكل شركة.

---

## 8. المصادر

**Bosta**
- [B1] https://docs.bosta.co/
- [B2] https://docs.bosta.co/api/ — https://docs.bosta.co/docs/category/api-docs/
- [B3] https://docs.bosta.co/docs/how-to/get-your-api-key/
- [B4] https://bosta.freshdesk.com/en/support/solutions/articles/36000414774-bosta-integrations
- [B5] https://github.com/bostaapp/bosta-nodejs (README + `src/utils/deliveryTypes.js` + `deliveryStates.js` + `pickupTimeSlots.js`)
- [B6] https://packagist.org/packages/bosta/bosta-sdk
- [B7] https://docs.bosta.co/docs/how-to/create-your-first-delivery/
- [B8] https://docs.bosta.co/docs/how-to/get-delivery-status-via-webhook/
- [B9] https://docs.bosta.co/docs/how-to/print-awbs/
- [B10] https://bosta.freshdesk.com/en/support/solutions/articles/36000339388-your-e-wallet-cash-out-transfers
- [B11] https://apps.shopify.com/bosta-shipping-app — https://apps.shopify.com/bosta-fulfillment
- [B12] https://help.wuilt.com/en/wuilt-news/new-ship-with-bosta-to-all-egyptian-governorates
- [B13] https://logupdateafrica.com/amp/latest-news/bosta-and-superjet-roll-out-egypts-same-day-network-1358225 — https://www.arageek.com/en/bosta-and-superjet-unite-for-nationwide-same-day-shipping-network-in-egypt
- [B14] https://wordpress.org/plugins/bosta-woocommerce — https://wordpress.org/plugins/bosta-fulfillment/
- [B15] https://apps.odoo.com/apps/modules/18.0/de_bosta_integration
- [B16] https://apps.shopify.com/bosta-shipping-app/reviews
- Bosta Capital: https://bosta.freshdesk.com/en/support/solutions/articles/36000427878-bosta-capital

**ShipBlu**
- [S1] https://github.com/ShipBlu/shipblu.github.io — https://docs.shipblu.com
- [S2] https://docs.shipblu.com/api-basics (`docs/_docs/04_api_basics.md`)
- [S3] https://docs.shipblu.com/tutorial (`05_tutorial.md`)
- [S4] https://docs.shipblu.com/api-reference (`08_api_reference.md`)
- [S5] https://docs.shipblu.com/statuses (`06_statuses.md`)
- [S6] https://docs.shipblu.com/webhooks (`07_webhooks.md`)
- [S7] `09_merchant_app.md` (Finances) في نفس المستودع — https://shipblu72137318794432249.freshdesk.com/en/support/solutions/articles/154000216183-instant-payout
- [S8] https://shipblu72137318794432249.freshdesk.com/en/support/solutions/articles/154000196090-billing-days-transfer-cycle-and-fees
- [S9] https://shipblu.zendesk.com/hc/en-us/articles/16441879767570-What-is-ShipBlu — https://shipblu.zendesk.com/hc/en-us/articles/16473723828626-How-to-integrate-my-custom-eCommerce-store
- [S10] https://apps.shopify.com/shipblu

**Aramex**
- [A1] https://www.aramex.com/docs/default-source/resourses/resourcesdata/shipping-services-api-manual.pdf
- [A2] https://www.aramex.com/content/uploads/109/232/42194/shipping-services-api-manual.pdf
- [A3] https://www.aramex.com/eg/en/developers-solution-center/aramex.com-platform
- [A4] https://www.aramex.com/eg/en/services-solutions/express
- [A5] https://www.ikea.com/eg/en/customer-service/services/delivery/aramex-pickup-points-pub3eec5fc0
- [A6] https://www.parcelandpostaltechnologyinternational.com/analysis/why-the-egyptian-last-mile-is-set-to-boom.html

**Mylerz**
- [M1] https://wordpress.org/plugins/mylerz/
- [M2] https://apps.shopify.com/mylerz-shipping
- [M3] https://www.wamda.com/en/2026/07/egypt-mylerz-brings-2-million-scale-logistics-infrastructure — https://enterpriseam.com/egypt/2026/07/15/mylerz-raises-over-egp-100-mn-to-fund-domestic-expansion/
- [M4] https://arabfinance.com/News/newdetailsH/544144

**J&T Express Egypt**
- [J1] https://packagist.org/packages/noouh/jt-shipping-api
- [J2] https://prnewswire.com/news-releases/jt-express-launches-network-in-egypt-further-expanding-global-footprint-301570910.html
- [J3] https://apps.shopify.com/j-t-egypt-1
- [J4] https://www.trackingmore.com/jt-express-eg-tracking-api

**Turbo**
- [T1] https://packagist.org/packages/mohamedhekal/shipbridge-turbo
- [T2] https://hr.wordpress.org/plugins/turbo/
- [T3] https://apps.shopify.com/turbo
- [T4] https://turbo.info/about

**Sprint**
- [SP1] https://africa.com/top-10-news/growing-africas-delivery-services
- [SP2] https://www.zawya.com/en/business/sprint-completes-1mln-shipments-in-2-years-xf7ypynz
- [SP3] https://www.zawya.com/en/press-release/sprint-celebrates-two-years-of-success-amp-processing-1mln-shipments-lkx0ugy0
- [SP4] https://apps.shopify.com/sprint-logistics

**Khazenly**
- [K1] https://www.zawya.com/en/press-release/companies-news/paymob-fortifies-its-digital-enablement-of-merchants-in-egypt-with-a-strategic-partnership-with-khazenly-m5jas2lh
- [K2] https://apps.shopify.com/khazenly

**Egypt Post**
- [EP1] https://packagist.org/packages/mohamedhekal/shipbridge-egyptpost
- [EP2] https://www.aftership.com/integrations/carriers/egypt-post — https://www.trackingmore.com/egypt-post-tracking-api

**المجمّعات**
- [AG1] https://apps.shopify.com/fincart-shipping-app
- [AG2] https://enterpriseam.com/egypt/2026/07/27/fincart-closes-usd-2-8-mn-seed-round/ — https://www.wamda.com/index.php/2026/07/fincart-lands-2-8-million-accelerate-regional-expansion
- [AG3] https://apps.shopify.com/voo-1 — https://www.menabytes.com/voo-pick-up-point-service/
- [AG4] https://www.egrow.com/en/blog/easyorders-carrier-integration-egypt-2026
- [AG5] https://shipsy.io/blogs/logistics-software-companies-in-egypt/ — https://www.clickpost.ai/carrier-integration/r2s
- [AG6] https://vc4a.com/ventures/filtareeq

**التوصيل الفوري**
- [OD1] https://www.uber.com/en-EG/newsroom/uber-launches-connect-in-egypt-its-latest-service-for-the-transportation-of-goods — https://developer.uber.com/docs/deliveries
- [OD2] https://en.wikipedia.org/wiki/Mrsool

**شركات متوقفة**
- [D1] https://www.cbinsights.com/company/fetchr-board
- [D2] https://www.bloomberg.com/news/articles/2021-10-06/top-backer-of-dubai-app-fetchr-warns-startup-faces-liquidation
- [D3] https://village.ai/company/r2s-logistics — https://www.menabytes.com/r2s-logistics-investment/

**الأسعار (استرشادية وقديمة)**
- [P1] https://almaal.org/best-and-cheapest-shipping-companies-in-egypt-between-governorates
