# LOTUS — صمّم تيشيرتك

منصة (PWA) لتصميم وطباعة التيشيرتات، والسوق الأساسي مصر. المستخدم بيختار القصّة واللون والتصميم، وبيشوف التيشيرت 3D على مانيكان شفاف، وبعدين يطلبه.

![الاستوديو على الديسكتوب](docs/screens/desktop-01-studio.png)

## محتوى الريبو

| المسار | المحتوى |
|---|---|
| `docs/REQUIREMENTS.md` | وثيقة المتطلبات: الرؤية، والأدوار، والقصص الثلاث، والدفع، والمطبعة، والأدمن، والـ Roadmap |
| `docs/screens/` | صور شاشات الديمو: الاستوديو بكل القصّات، والسلة، والدفع، وتتبع الطلب (موبايل وديسكتوب) |
| `demo/index.html` | الديمو التفاعلي: صفحة واحدة شغّالة بـ three.js |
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

الديمو بيحمّل three.js من jsDelivr، والموديلات من `assets/3d/models/`.

## الشاشات (موبايل)

| الاستوديو | أوفر سايز | بولو | هودي |
|---|---|---|---|
| ![](docs/screens/mobile-01-studio.png) | ![](docs/screens/mobile-02-oversize.png) | ![](docs/screens/mobile-03-polo.png) | ![](docs/screens/mobile-04-hoodie.png) |

| السلة | الدفع والتوصيل | تتبع الطلب |
|---|---|---|
| ![](docs/screens/mobile-05-cart.png) | ![](docs/screens/mobile-06-checkout.png) | ![](docs/screens/mobile-07-tracking.png) |

## الموديلات 3D

![بولو](assets/3d/previews/polo_closeup.png)

التفاصيل الكاملة لطريقة العمل وإعادة البناء في [`assets/3d/README.md`](assets/3d/README.md).
