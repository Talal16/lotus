# T-BOX · تي بوكس — صمّم تيشيرتك

> **t.shirt dream box.** اسم المشروع الأساسي بقى T-BOX · تي بوكس (كان اسمه LOTUS، ولسه متاح كثيم تاني بـ `?brand=lotus`).
>
> **جرّب الديمو:** https://talal16.github.io/lotus/ (GitHub Pages من فرع `gh-pages`، اللي فيه صفحات `demo/` والموديلات 3D بس. أي تعديل على main لازم يتنسخ عليه).

منصة (PWA) لتصميم وطباعة التيشيرتات، والسوق الأساسي مصر. المستخدم بيختار القصّة واللون والتصميم، وبيشوف التيشيرت 3D على مانيكان شفاف، وبعدين يطلبه.

![الاستوديو على الديسكتوب](docs/screens/desktop-01-studio.png)

## محتوى الريبو

| المسار | المحتوى |
|---|---|
| `docs/REQUIREMENTS.md` | وثيقة المتطلبات: الرؤية، والأدوار، والقصص الثلاث، والدفع، والمطبعة، والأدمن، والـ Roadmap |
| `docs/screens/` | صور شاشات الديمو: الاستوديو بكل القصّات، والسلة، والدفع، وتتبع الطلب (موبايل وديسكتوب) |
| `demo/index.html` | الديمو التفاعلي: صفحة واحدة شغّالة بـ three.js |
| `demo/admin.html` | لوحة المدير: مجموعة إحصائيات (نظرة عامة، المبيعات، التشغيل، العملاء) ومجموعة نصائح |
| `demo/print.html` | بوابة المطبعة: طابور الشغل، وتفاصيل الطلب والملفات، وفحص الجودة، والتسليم للمندوب، والأداء |
| `mcp/` | سيرفر MCP: التصميم والطلب والتتبع والإشعارات من ChatGPT و Claude (شوف `docs/MCP.md`) |
| `docs/MCP.md` | إزاي العميل يطلب من ChatGPT و Claude، وليه الإشعارات بتطلع من عندنا |
| `docs/DELIVERY_INTEGRATIONS.md` | بحث شركات الشحن في مصر، والتوصية (Bosta، و ShipBlu احتياطي)، وتصميم التكامل |
| `demo/vote.html` | صفحة التصويت: أي حد معاه اللينك يختار الأحلى ويقيّم بالنجوم من غير تسجيل |
| `demo/lotus-art.js` | الحاجات المشتركة بين الاستوديو واللعبة والتصويت: القصّات، والألوان، والتصاميم، والرسم، و«تصاميمي» |
| `mcp/src/share.ts` | API الشير والتصويت: إنشاء تصويت، وصوت مجهول، والحماية من التلاعب، ولينك بمعاينة لواتساب وفيسبوك |
| `docs/SHARE_VOTE.md` | إزاي التصميم بقى لعبة، وإزاي الشير والتصويت شغالين، وإزاي نشغّلهم بجد |
| `demo/lotus-track.js` + `mcp/src/tiktok.ts` | TikTok Pixel و Events API: تتبّع بعد الموافقة، ونفس `event_id` من المتصفح والسيرفر |
| `docs/TIKTOK.md` | فيديو تيك توك من الاستوديو، والـ Pixel، وإزاي نشغّلهم |
| `demo/brand.js` | الثيمات: T-BOX · تي بوكس هو الأساسي، و LOTUS ثيم تاني (`?brand=lotus` أو زرار 🎨 في الهيدر) |
| `docs/BRAND_TBOX.md` · `assets/brand/tbox/` | هوية تي بوكس: الألوان، والخطوط، واللوجو، والتباين |
| `demo/play.html` | لعبة «ساحة الألوان»: باتل رويال سهلة بالألوان، ١٦ لاعب، ماتش ٣ دقايق، موبايل وكمبيوتر |
| `docs/GAME_DESIGN.md` | خطة اللعبة: القصة، والمواسم السبعة، والاقتصاد، والأونلاين |
| `design/ui-canvas/` | نماذج الـ UI: ٣ قصص × ٣ ثيمات، ونسخ الموبايل، وشاشات السلة والدفع والتتبع |
| `assets/3d/models/` | ٧ موديلات GLB معمولة بمحاكاة القماش: عادي، وأوفر سايز، وسليم، وكروب، وكم طويل، وبولو، وهودي |
| `assets/3d/previews/` | رندرات الموديلات من Blender |
| `assets/3d/pipeline/` | كود عمل الموديلات: الباترون، والمحاكاة في Blender، والـ normal maps |
| `assets/3d/web/lotus-garment.js` | موديول تحميل الموديل في الموقع: اللون، والطباعة، وخامة القماش |

## تشغيل الديمو

```bash
python3 -m http.server 8000
# افتح بعدها http://localhost:8000/demo/
```

الديمو بيحمّل three.js من jsDelivr، والموديلات من `assets/3d/models/`. الموديلات مضغوطة بـ meshopt، والـ textures بـ WebP، وحجم الموديل ٢٠٠-٣٧٠ ك.ب بعد ما كان ١-٢.٤ م.ب. لوحة المدير على `/demo/admin.html`، وبوابة المطبعة على `/demo/print.html`.

## الشاشات (موبايل)

| الاستوديو | أوفر سايز | بولو | هودي |
|---|---|---|---|
| ![](docs/screens/mobile-01-studio.png) | ![](docs/screens/mobile-02-oversize.png) | ![](docs/screens/mobile-03-polo.png) | ![](docs/screens/mobile-04-hoodie.png) |

| السلة | الدفع والتوصيل | تتبع الطلب |
|---|---|---|
| ![](docs/screens/mobile-05-cart.png) | ![](docs/screens/mobile-06-checkout.png) | ![](docs/screens/mobile-07-tracking.png) |

## الاستوديو كأنه لعبة، والشير والتصويت

لفلات و XP، ومهمّات، ونتيجة للستايل، وزرار «فاجئني»، وتصاميم بتتفتح مع اللفل، و«تصاميمي» عشان تعمل كذا تصميم.
«شير وخد رأي الناس» بيعمل لينك تصويت، والناس بتصوّت من غير تسجيل. التفاصيل في `docs/SHARE_VOTE.md`.

| الاستوديو | اختار التصاميم | اللينك جاهز | التصويت | النتايج |
|---|---|---|---|---|
| ![](docs/screens/studio-game-xp.jpg) | ![](docs/screens/studio-share-pick.jpg) | ![](docs/screens/studio-share-link.jpg) | ![](docs/screens/vote-mobile.jpg) | ![](docs/screens/vote-results-mobile.jpg) |

## البراند: T-BOX · تي بوكس

ثيم كامل بالدهبي والأسود والكريمي، والاسم بالعربي في الهيدر. ده الشكل الأساسي، والـ LOTUS القديم بـ `?brand=lotus`. التفاصيل في `docs/BRAND_TBOX.md`.

| الاستوديو | موبايل | اللعبة | المدير |
|---|---|---|---|
| ![](docs/screens/tbox-studio.jpg) | ![](docs/screens/tbox-studio-mobile.jpg) | ![](docs/screens/tbox-game-lobby.jpg) | ![](docs/screens/tbox-admin.jpg) |

## فيديو تيك توك

من الاستوديو: «اعمل الفيديو» بيطلّع فيديو ٩:١٦ للتيشيرت وهو بيلف، ومعاه كارت تي بوكس ومزيكا، جوّه المتصفح من غير AI. التفاصيل في `docs/TIKTOK.md`.

![](docs/screens/tiktok-video-frames.jpg)

## اللعبة: ساحة الألوان

اللاعب بيلبس التيشيرت اللي صمّمه في الاستوديو (اللون والطباعة قدّام وورا)، وبعد الماتش زرار يرجّعه يطبعه.

| تيشيرتك في اللوبي | تيشيرتك في الماتش |
|---|---|
| ![](docs/screens/game-studio-shirt-lobby.jpg) | ![](docs/screens/game-studio-shirt.jpg) |

| النزول بالمظلّة | الغيمة بتقفل | الفوز | موبايل |
|---|---|---|---|
| ![](docs/screens/game-01-drop.png) | ![](docs/screens/game-02-zone.png) | ![](docs/screens/game-03-win.png) | ![](docs/screens/game-mobile.png) |

## لوحة المدير

| نظرة عامة | التشغيل | النصايح |
|---|---|---|
| ![](docs/screens/admin-01-overview.png) | ![](docs/screens/admin-02-ops.png) | ![](docs/screens/admin-03-tips.png) |

كل الأرقام في اللوحة بيانات تجريبية، ومكتوب عليها كده.

## بوابة المطبعة

| طابور الشغل | تفاصيل الطلب | التسليم للمندوب | موبايل |
|---|---|---|---|
| ![](docs/screens/print-01-queue.png) | ![](docs/screens/print-02-job.png) | ![](docs/screens/print-03-pickup.png) | ![](docs/screens/print-mobile.png) |

## ChatGPT و Claude (MCP)

![كارت المعاينة جوّه الشات](docs/screens/mcp-widget.png)

```bash
cd mcp && npm install && npm test
```

## الموديلات 3D

![بولو](assets/3d/previews/polo_closeup.png)

التفاصيل الكاملة لطريقة العمل وإعادة البناء في [`assets/3d/README.md`](assets/3d/README.md).
