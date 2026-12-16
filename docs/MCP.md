# LOTUS في ChatGPT و Claude (MCP)

الهدف: العميل يكلّم ChatGPT أو Claude، ويعمل التصميم هناك، ويبعت الطلب لينا من هناك، ويتابعه من هناك، وكمان يوصله إشعار من عندنا بكل خطوة.

الكود موجود في [`mcp/`](../mcp). هو سيرفر MCP مكتوب بـ TypeScript، بيشتغل على Streamable HTTP، ومتجرّب بـ client حقيقي (٢٠ فحص end-to-end).

---

## ١. التجربة من ناحية العميل

```
العميل:  عايز تيشيرت أوفر سايز أسود مكتوب عليه "مش فاضي" بخط عريض وLOTUS صغيرة ورا
Claude:  [create_design]  ← بيظهر كارت فيه التيشيرت من قدّام وورا
         ده التصميم. مقاسك كام وهتبعته لفين؟
العميل:  L، اتنين، إسكندرية، والكوبون LOTUS10
Claude:  [get_quote]      ← كارت السعر: ١١٢٩ ج.م شامل الشحن (٢-٣ أيام)
العميل:  تمام، الدفع عند الاستلام. العنوان …
Claude:  [place_order]    ← ملخّص نهائي ومفيش حاجة اتسجّلت لسه
         أأكّد الطلب؟
العميل:  أكّد
Claude:  [place_order confirm=true]  ← الطلب LT-24307 اتسجّل
         تحب نبعتلك التحديثات على واتساب؟
العميل:  آه
Claude:  [subscribe_notifications]
… بعد يومين على واتساب:  "LOTUS: طلبك LT-24307 اتسلّم لشركة الشحن · تتبّع: …"
العميل (في نفس الشات):  طلبي وصل فين؟
Claude:  [track_order]    ← كارت الحالة: Bosta · مع المندوب
```

## ٢. الأدوات (tools)

| الأداة | بتعمل إيه | بتغيّر حاجة؟ |
|---|---|---|
| `list_products` | القصّات والألوان والمقاسات والخطوط ومقاسات الطباعة، وسعر الشحن لكل محافظة | لأ |
| `create_design` | بتحفظ التصميم: القصّة واللون وطبقة نص أو صورة لكل جهة. بترجّع `design_id` ومعاينة ولينك `edit_url` يفتح الاستوديو ثلاثي الأبعاد للتعديل الدقيق | بتحفظ مسودة |
| `get_quote` | السعر بالظبط: الخصم والشحن ورسوم الدفع عند الاستلام | لأ |
| `place_order` | **على خطوتين**: الأولى بترجّع الملخّص و`confirmation_token` ومن غير ما تسجّل حاجة، والتانية بـ `confirm=true` بتسجّل الطلب | آه |
| `track_order` | الحالة والتايم لاين وشركة الشحن ورقم البوليصة | لأ |
| `list_my_orders` | طلبات العميل | لأ |
| `cancel_order` | بتلغي الطلب، بس قبل ما يدخل المطبعة | آه (`destructiveHint`) |
| `subscribe_notifications` | إشعارات على واتساب / SMS / إيميل / web push، لطلب واحد أو لكل الطلبات | آه |

قواعد التصميم:
- **السعر عمره ما بيطلع من الموديل.** كل الأرقام جاية من `get_quote`.
- **التأكيد إجباري.** رمز التأكيد بيتستخدم مرة واحدة بس، وصالح ١٥ دقيقة، ومربوط بنفس المستخدم.
- **الفلوس عمرها ما بتعدّي على الشات.** الكارت والمحافظ و InstaPay بيرجعوا `payment_url` على دومين LOTUS (عن طريق Paymob أو Kashier)، والعميل بيدفع هناك.
- كل الأدوات عليها `annotations` (`readOnlyHint`/`destructiveHint`/`openWorldHint`)، عشان ChatGPT و Claude يقرروا إمتى يسألوا العميل قبل ما ينفّذوا.

## ٣. الكارت اللي بيظهر جوّه الشات (UI)

- الملف `mcp/src/widget.ts` فيه صفحة HTML صغيرة، بترسم التيشيرت باللون والطباعة، أو كارت السعر، أو شريط حالة الطلب. الصفحة ملهاش أي اتصال بالنت.
- بتتسجّل كـ resource بطريقتين:
  - `ui://lotus/preview-v1.html` بنوع `text/html+skybridge` لـ **ChatGPT Apps SDK**، والأداة بتشاور عليه بـ `_meta["openai/outputTemplate"]`.
  - `ui://lotus/app-preview-v1.html` بنوع `text/html;profile=mcp-app` لـ **MCP Apps** (Claude وأي host تاني)، والأداة بتشاور عليه بـ `_meta.ui.resourceUri`.
- الصفحة بتقرا البيانات من `window.openai.toolOutput` في ChatGPT، ومن رسالة `ui/notifications/tool-result` في MCP Apps.
- لو الـ host مش بيعرض UI، كل أداة بترجّع كمان نص عربي كامل، فالتجربة بتفضل شغّالة من غير الكارت.
- ⚠️ لازم نراجع بروتوكول MCP Apps على آخر نسخة من المواصفات قبل الإطلاق، لأنه لسه بيتطوّر.

## ٤. الإشعارات: ليه بتطلع من عندنا

لا ChatGPT ولا Claude بيسمحوا لسيرفر خارجي يبعت رسالة في الشات من نفسه. الشات بيتحرّك بس لما العميل يكتب. عشان كده:

1. كل تغيير في حالة الطلب بييجي من مصدر واحد من دول:
   - بوابة المطبعة (`demo/print.html`)
   - webhook الدفع (Paymob)
   - webhook شركة الشحن (Bosta أو ShipBlu؛ شوف [DELIVERY_INTEGRATIONS.md](DELIVERY_INTEGRATIONS.md))
   
   وكلهم بيعدّوا على `POST /internal/orders/:id/status`.
2. الـ `Store` بيطلّع event، و `notify.ts` بيبعته على القنوات اللي العميل اختارها من `subscribe_notifications`:
   - **واتساب**: WhatsApp Business Cloud API، بقوالب متوافق عليها (utility templates).
   - **SMS**: مزوّد محلي زي Victory Link أو Cequens.
   - **إيميل**.
   - **web push**: لو العميل مركّب الـ PWA.
3. الرسالة فيها رقم الطلب ولينك التتبّع. ولو العميل رجع للشات وسأل، `track_order` بيجيب نفس الحالة.

الحالات اللي بتطلّع إشعار:

```
اتأكد → في المطبعة → جاهز للشحن → اتسلّم لشركة الشحن → مع المندوب → اتسلّم
```

(والإلغاء كمان بيطلّع إشعار.)

## ٥. الحساب والأمان (OAuth)

- المستخدم بيعمل "Connect" من ChatGPT أو Claude، فيتفتح له تسجيل دخول LOTUS (رقم الموبايل و OTP)، وبعدها الشات ياخد access token.
- السيرفر **Resource Server** بس. بيعلن `/.well-known/oauth-protected-resource`، وده عن طريق `mcpAuthMetadataRouter` من الـ SDK.
- سيرفر الحسابات (`AUTH_ISSUER`) لازم يدعم:
  - OAuth 2.1
  - PKCE (S256)
  - **Dynamic Client Registration**، لأن ChatGPT و Claude بيسجّلوا نفسهم أوتوماتيك.
  - Token introspection (RFC 7662)
- كل توكن بيتحقق إن الـ audience بتاعه هو رابط `/mcp` بتاعنا، وإن فيه scope اسمه `orders`.
- كل طلب وكل تصميم مربوط بالـ `sub` اللي في التوكن. العميل عمره ما يشوف طلب حد تاني، وده متغطّي في الاختبار.
- مسارات `/internal/*` محمية بـ `INTERNAL_KEY`، ومش متاحة للشات أصلاً.
- البيانات الشخصية: الاسم والموبايل والعنوان بيروحوا لنا ولشركة الشحن بس، ومش بنرجّع العنوان كامل في الرد (المحافظة والمدينة بس).
- القناة (chatgpt / claude / mcp) بتتسجّل على كل طلب، عشان تظهر في لوحة المدير تحت "القناة".

## ٦. تشغيله محليًا

```bash
cd mcp && npm install
```

```bash
npm test
```

```bash
LOTUS_DEV_TOKENS=dev-token:user-dev npm run dev
```

السيرفر بيشتغل على `http://localhost:8787/mcp`. التوكن `dev-token` شغّال في التطوير بس.

## ٧. ربطه بـ Claude و ChatGPT

> الخطوات دي حسب واجهات Claude و ChatGPT وقت كتابة الملف (ديسمبر ٢٠٢٦)، فراجعها قبل الإطلاق.

**Claude** (claude.ai والديسكتوب والموبايل):
- **Settings → Connectors → Add custom connector**، والرابط `https://mcp.lotus.example/mcp`.
- Claude بيكتشف OAuth لوحده ويفتح تسجيل دخول LOTUS.
- للفرق (Team/Enterprise) الأدمن بيضيفه مرة واحدة للكل.
- بعد كده نقدّمه في دليل الـ connectors.

**ChatGPT**:
- للتجربة: **Settings → Apps & Connectors → Advanced → Developer mode**، وبعدها نعمل App جديد بنفس الرابط.
- للنشر للكل: نقدّم الـ App في دليل ChatGPT Apps، ومعاه:
  - سياسة الخصوصية
  - وصف الأدوات
  - صور الكارت
  - حساب تجريبي للمراجعين

**المتطلبات:**
- رابط HTTPS عام.
- شهادة TLS سليمة.
- الرد على `POST /mcp` في أقل من ~١٠ ثواني. الأدوات كلها سريعة لأن التصميم بيتحفظ كبيانات، والرندر بيتعمل في الكارت.

## ٨. الإنتاج: الخطوات الجاية

1. نستبدل `Store` الوهمي بنداءات على backend الحقيقي، بنفس الأشكال (`src/store.ts`).
2. سيرفر الحسابات: OTP بالموبايل، و DCR، و introspection.
3. `/pay/:id` يروح على Paymob Intention API، والـ webhook بتاعه يحدّث الحالة لـ `confirmed`.
4. ربط `notify.ts` بـ WhatsApp Cloud API (القوالب لازم تتراجع من Meta قبلها بأسبوع تقريبًا).
5. تحميل صور العميل: `image_url` لازم يبقى https عام. نضيف أداة `upload_artwork` بترجّع رابط رفع موقّع (signed URL) على التخزين بتاعنا.
6. حدود الاستخدام (rate limits) لكل مستخدم، ولوج لكل نداء أداة بالقناة، ويظهر في لوحة المدير.
7. Monitoring: نسبة الأخطاء لكل أداة، والتحويل من `create_design` لـ `place_order`.
