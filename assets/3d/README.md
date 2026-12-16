# LOTUS — موديلات الملابس 3D

موديلات الملابس اللي بنعرضها في الموقع بأسلوب المانيكان الشفاف: الهدوم لوحدها من غير جسم. عملناها بنفسنا من الصفر، فمفيش عليها أي حقوق لحد تاني.

## الموديلات (`models/`)

| الملف | القصّة | طريقة العمل | الحجم |
|---|---|---|---|
| `regular.glb` | تيشيرت عادي | محاكاة قماش | 1.2 MB |
| `oversize.glb` | أوفر سايز | محاكاة قماش | 1.6 MB |
| `slim.glb` | سليم | محاكاة قماش | 1.2 MB |
| `crop.glb` | كروب | محاكاة قماش | 0.9 MB |
| `longsleeve.glb` | كم طويل (بأسورة رِب) | محاكاة قماش | 1.8 MB |
| `polo.glb` | بولو | محاكاة قماش | 1.6 MB |
| `hoodie.glb` | هودي | محاكاة قماش | 2.4 MB |

### الموديلات المعمولة بمحاكاة القماش (`pipeline/sim/`)

دي نفس طريقة Marvelous Designer وCLO3D، بس معمولة كلها جوه Blender:

1. **الباترون** (`pattern.py`): قطع مسطّحة بمقاسات حقيقية (مقاس M): قدّام، وضهر، وكُمّين.
   - كل قصّة ليها مقاساتها في `tee_spec()`: عرض الصدر، والطول، وعمق الإبط، ونزلة الكتف، وعرض الكم وطوله.
   - القطع بتتقسّم مثلثات بطول حوالي ١ سم.
2. **المانيكان** (`body.py`): جسم مقاس M، والدراع بزاوية بنحددها (٥٠° للكم القصير، و٣٥° للكم الطويل).
3. **الخياطة والتلبيس** (`make_tee.py`):
   - القطع بتتحط حوالين المانيكان، وبتتخيّط بـ sewing springs، وبعدها الجاذبية بتشتغل.
   - شكل القماش الطبيعي هو الباترون المسطّح نفسه (rest shape key)، علشان كده الثنيات بتطلع طبيعية.
4. **التشطيب:**
   - لحام الخياطات.
   - تنعيم بسيط للتكسير الصغير.
   - تُخن قماش ٢٫٨ مم.
   - ظلال الثنيات (AO) لكل نقطة في الموديل.
5. **الـ UV هو الباترون نفسه:** علشان كده الـ normal map (`nmap.py`) بترسم التفاصيل في أماكنها الحقيقية: خطوط الخياطة، وغرزتين متقطّعتين عند الديل والكم، ورقبة رِب بضلوع حقيقية وغرزة تغطية تحتها.

### البولو والهودي والكم الطويل (`make_garment.py` + `pattern2.py` + `nmap2.py`)

نفس طريقة التيشيرت، ومعاها قطع وتفاصيل زيادة:

- **البولو:**
  - قماش بيكيه أتقل شوية.
  - كم بأستك رِب.
  - صدر بزرارين (بلاكيت). الغرز في الـ normal map، والزراير geometry حقيقية.
  - الياقة بتتبني بعد المحاكاة على خط الرقبة اللي نزل فعلًا: جزء واقف ٢٫٨ سم، وجزء نازل بيتزق برّه القماش علشان ما يدخلش جواه.
- **الهودي:**
  - مِلتون تقيل: كتلة ٠٫٢٠، وbending ٣، وتُخن ٤٫٥ مم.
  - كابيشون من قطعتين متخيّطين ومتلبّسين على رأس مخفية (collider) بأسلوب الـ ghost mannequin.
  - حزام وسط وأساور رِب، كقطع باترون حقيقية متخيّطة.
  - جيب كنغر في الـ normal map.
  - حبلين بينزلوا على سطح القماش بالـ ray casting.
- **حماية:**
  - لو فيه نقط طارت في المحاكاة، بتترجع مكانها أوتوماتيك من النقط اللي جنبها.
  - الـ solidify شغّال من غير even offset، لأنه كان بيعمل شوك في أماكن الطيّ الحادة.

```bash
pip install bpy==5.3.1 numpy scipy scikit-image trimesh matplotlib pillow
bash pipeline/sim/build_all.sh      # كل قصّة بتاخد من ٤ لـ ١٢ دقيقة على CPU
```

لو عايز تعدّل قصّة: غيّر أرقامها في `tee_spec()` جوه `pattern.py` وأعد التشغيل.

### محتوى ملف GLB

- mesh مقفول وبتُخن، ومن غير أي جسم.
- **normal map** من ٢٠٤٨ لـ ٤٠٩٦ بكسل، فيها الخياطات والرِب.
- **TANGENT** و**TEXCOORD_0** (الـ UV هو الباترون).
- attribute **`_AO`**: ظلال الثنيات، لكل نقطة.
- attribute **`_RIB`**: قيمته ١ في رقبة الرِب.

الإحداثيات: y لفوق، والوش ناحية +z، والوحدة متر.

### الضغط للإنتاج

الملفات اللي في `models/` مضغوطة:
- الهندسة متضغطة بـ **meshopt** وبـ quantization (`EXT_meshopt_compression` + `KHR_mesh_quantization`).
- الـ normal map بقت **WebP** مقاس 1024.
- حجم الموديل بقى ٢٠٠-٣٧٠ ك.ب، بعد ما كان من ١ لـ ٢.٤ م.ب.
- `_AO` و `_RIB` فضلوا float زي ما هم.

```bash
npx @gltf-transform/cli@4 optimize raw.glb models/regular.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 --simplify false --instance false
```

اللودر لازم يتضبط عليه `setMeshoptDecoder(MeshoptDecoder)`. والـ quantization بيحط scale على الـ node، و`lotus-garment.js` بيرجّعه أرقام بالمتر (`bakeQ`)، لأن الـ shader بيقرا مكان النقطة على طول.

## الاستخدام في الموقع (`web/lotus-garment.js`)

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createGarment } from './lotus-garment.js';

const g = await createGarment(THREE, GLTFLoader, '/3d/models/regular.glb', { fit: 'regular', color: '#1c2a48', meshopt: MeshoptDecoder });
scene.add(g.mesh);
g.setColor('#6b1f2a');
g.setPrint('front', designCanvas, { size: 0.28 });   // عرض الطباعة بالمتر
```

- الموديول بيقرا الصيغتين: النسخة الجديدة اللي فيها `_AO`، والنسخة القديمة (SDF) اللي بتستخدم occlusionTexture.
- المشهد محتاج environment map (مثلًا `RoomEnvironment`) وtone mapping من نوع AgX أو ACES.
- اتجرّب على three.js 0.170.

## اللي فاضل

- **جيب الهودي:** حاليًا normal map بس. ممكن يبقى قطعة قماش متخيّطة فوق الصدر.
- **فتحة كابيشون الهودي:** فيها تجعيد بسيط عند الوش من ناحية الشمال. جرّبت أحرّك الرأس المخفية (collider) لورا ولفوق، والنتيجة بقت أسوأ، فرجّعتها زي ما كانت.
- **ضغط الملفات للإنتاج:** Draco/meshopt + KTX2 باستخدام `gltf-transform`. ومحتاجين نسخة USDZ علشان AR على الآيفون.
