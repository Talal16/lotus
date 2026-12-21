// UI strings. Content (designs, categories, fits…) carries its own _ar / _en fields.
import { lang } from './util.js';
const S = {
  home: ['الرئيسية', 'Home'], designs: ['التصاميم', 'Designs'], studio: ['صمّم', 'Design'], cart: ['السلة', 'Cart'], account: ['حسابي', 'Account'], track: ['تتبّع طلبك', 'Track order'],
  admin: ['الإدارة', 'Admin'], print: ['المطبعة', 'Print'],
  hero_t: ['اصنع قطعتك', 'Make your piece'], hero_p: ['اختار من مئات التصاميم أو اكتب كلامك وارفع صورتك، وشوف التيشيرت قدامك 2D أو 3D قبل ما تطلبه. بنطبع ونوصّل لكل محافظات مصر.', 'Pick from hundreds of designs or add your words and photos, see it in 2D or 3D before you order. Printed and delivered across Egypt.'],
  start: ['ابدأ التصميم', 'Start designing'], browse: ['تصفّح التصاميم', 'Browse designs'], cats: ['التصنيفات', 'Categories'], featured: ['مختارات', 'Featured'], popular: ['الأكثر طلبًا', 'Most popular'],
  all: ['الكل', 'All'], search: ['دوّر على تصميم…', 'Search designs…'], more: ['اعرض أكتر', 'Show more'], none: ['مفيش نتايج', 'No results'],
  sort_popular: ['الأكثر طلبًا', 'Popular'], sort_new: ['الأحدث', 'Newest'], sort_rare: ['النادر الأول', 'Rarest'], sort_az: ['أبجدي', 'A–Z'],
  for_light: ['للألوان الفاتحة', 'For light shirts'], for_dark: ['للألوان الغامقة', 'For dark shirts'],
  front: ['أمام', 'Front'], back: ['ضهر', 'Back'], v2d: ['2D', '2D'], v3d: ['3D', '3D'], tab_lib: ['تصاميم', 'Designs'], tab_text: ['نص', 'Text'], tab_img: ['صورتك', 'Photo'], tab_mine: ['تصاميمي', 'Mine'],
  layers: ['على التيشيرت', 'On the shirt'], fit: ['الموديل', 'Fit'], color: ['اللون', 'Colour'], fabric: ['القماش', 'Fabric'], size: ['المقاس', 'Size'], qty: ['الكمية', 'Qty'],
  add_cart: ['أضف للسلة', 'Add to cart'], save: ['احفظ', 'Save'], added: ['اتضاف للسلة', 'Added to cart'], saved: ['اتحفظ في تصاميمي', 'Saved'], update_cart: ['حدّث السلة', 'Update cart'],
  add_text: ['أضف النص', 'Add text'], your_text: ['اكتب كلامك', 'Your text'], upload: ['ارفع صورة', 'Upload image'], upload_note: ['PNG أو JPG، ويُفضّل خلفية شفافة. الصور بتتراجع قبل الطباعة.', 'PNG or JPG, ideally transparent. Images are reviewed before printing.'],
  del: ['امسح', 'Delete'], dup: ['كرّر', 'Duplicate'], center: ['في النص', 'Centre'], up: ['لقدّام', 'Forward'], bigger: ['كبّر', 'Bigger'], smaller: ['صغّر', 'Smaller'],
  drag_hint: ['اسحب التصميم وحرّكه • المقبض للتكبير والتدوير', 'Drag to move • handle to resize and rotate'], spin_hint: ['اسحب علشان تلف التيشيرت', 'Drag to turn the shirt'],
  clash: ['التصميم ممكن ميبانش كويس على اللون ده، جرّب لون تاني', 'The design may not show well on this colour — try another'],
  empty_side: ['الوش ده فاضي: اختار تصميم من الشمال أو اكتب نص', 'This side is empty: pick a design or add text'],
  cart_empty: ['السلة فاضية', 'Your cart is empty'], checkout: ['كمّل الطلب', 'Checkout'], subtotal: ['المجموع', 'Subtotal'], shipping: ['الشحن', 'Shipping'], discount: ['الخصم', 'Discount'], cod_fee: ['رسوم الدفع عند الاستلام', 'COD fee'], total: ['الإجمالي', 'Total'],
  coupon: ['كود خصم', 'Coupon'], apply: ['طبّق', 'Apply'], edit: ['عدّل', 'Edit'], remove: ['شيل', 'Remove'],
  name: ['الاسم', 'Name'], phone: ['الموبايل', 'Mobile'], gov: ['المحافظة', 'Governorate'], city: ['المدينة / الحي', 'City / district'], street: ['الشارع', 'Street'], building: ['رقم العمارة', 'Building'], floor: ['الدور', 'Floor'], apt: ['الشقة', 'Apartment'], landmark: ['علامة مميزة', 'Landmark'], notes: ['ملاحظات', 'Notes'],
  pay: ['طريقة الدفع', 'Payment'], cod: ['كاش عند الاستلام', 'Cash on delivery'], card: ['كارت (فيزا / ميزة)', 'Card (Visa / Meeza)'], wallet: ['محفظة (فودافون كاش…)', 'Wallet (Vodafone Cash…)'], soon: ['قريب', 'soon'],
  place: ['أكّد الطلب', 'Place order'], order: ['طلب', 'Order'], placed: ['طلبك وصلنا 🎉', 'Order received 🎉'], code: ['كود الطلب', 'Order code'],
  login: ['دخول', 'Sign in'], send_code: ['ابعت الكود', 'Send code'], verify: ['تأكيد', 'Verify'], logout: ['خروج', 'Sign out'], my_orders: ['طلباتي', 'My orders'], my_designs: ['تصاميمي', 'My designs'], favs: ['المفضلة', 'Favourites'],
};
export const t = (k) => (S[k] ? S[k][lang() === 'en' ? 1 : 0] : k);
export function setLang(l) {
  document.documentElement.lang = l; document.documentElement.dir = l === 'en' ? 'ltr' : 'rtl';
  try { localStorage.setItem('tbox-lang', l); } catch {}
}
