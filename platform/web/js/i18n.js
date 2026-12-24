// UI strings used in more than one place. One-off strings sit next to their markup as tx('عربي', 'English');
// content (designs, categories, fits…) carries its own _ar / _en fields.
import { lang } from './util.js';
const S = {
  home: ['الرئيسية', 'Home'], designs: ['الرموز', 'Symbols'], studio: ['صمّم', 'Design'], cart: ['السلة', 'Cart'], account: ['حسابي', 'Account'], track: ['تتبّع طلبك', 'Track order'], game: ['العب واكسب خصم', 'Play for a discount'],
  admin: ['الإدارة', 'Admin'], print: ['المطبعة', 'Print'], menu: ['القائمة', 'Menu'],
  start: ['ابدأ التصميم', 'Start designing'], cats: ['التصنيفات', 'Categories'], popular: ['الأكثر طلبًا', 'Most popular'],
  all: ['الكل', 'All'], search: ['دوّر على رمز', 'Search symbols'], more: ['اعرض أكتر', 'Show more'], none: ['مفيش نتايج', 'No results'],
  sort_popular: ['الأكثر طلبًا', 'Popular'], sort_new: ['الأحدث', 'Newest'], sort_az: ['أبجدي', 'A–Z'],
  front: ['الأمام', 'Front'], back: ['الضهر', 'Back'],
  fit: ['الموديل', 'Model'], color: ['اللون', 'Colour'], fabric: ['القماش', 'Fabric'], size: ['المقاس', 'Size'], qty: ['الكمية', 'Quantity'],
  add_cart: ['أضف للسلة', 'Add to cart'], save: ['احفظ', 'Save'], added: ['اتضاف للسلة', 'Added to cart'], saved: ['اتحفظ في تصاميمي', 'Saved to my designs'], update_cart: ['حدّث السلة', 'Update cart'], share: ['شارك', 'Share'],
  del: ['امسح', 'Delete'], bigger: ['كبّر', 'Bigger'], smaller: ['صغّر', 'Smaller'], rotate: ['لفّ', 'Rotate'],
  cart_empty: ['السلة فاضية', 'Your cart is empty'], checkout: ['كمّل الطلب', 'Checkout'], subtotal: ['المجموع', 'Subtotal'], shipping: ['الشحن', 'Shipping'], discount: ['الخصم', 'Discount'], cod_fee: ['رسوم الدفع عند الاستلام', 'Cash on delivery fee'], total: ['الإجمالي', 'Total'], free: ['مجاني', 'Free'],
  coupon: ['كود الخصم', 'Discount code'], apply: ['طبّق', 'Apply'], edit: ['عدّل', 'Edit'], remove: ['شيل', 'Remove'],
  name: ['الاسم', 'Name'], phone: ['الموبايل', 'Mobile'], gov: ['المحافظة', 'Governorate'], city: ['المدينة أو الحي', 'City or district'], street: ['الشارع', 'Street'], building: ['العمارة', 'Building'], floor: ['الدور', 'Floor'], apt: ['الشقة', 'Apartment'], landmark: ['علامة مميزة', 'Landmark'], notes: ['ملاحظات', 'Notes'],
  pay: ['طريقة الدفع', 'Payment'], cod: ['كاش عند الاستلام', 'Cash on delivery'], card: ['كارت (فيزا / ميزة)', 'Card (Visa / Meeza)'], wallet: ['محفظة (فودافون كاش…)', 'Wallet (Vodafone Cash…)'], soon: ['قريب', 'soon'],
  place: ['أكّد الطلب', 'Place order'], order: ['طلب', 'Order'], placed: ['طلبك وصلنا', 'Order received'], code: ['كود الطلب', 'Order code'],
  login: ['دخول', 'Sign in'], send_code: ['ابعت الكود', 'Send code'], verify: ['تأكيد', 'Verify'], logout: ['خروج', 'Sign out'], my_orders: ['طلباتي', 'My orders'], my_designs: ['تصاميمي', 'My designs'], favs: ['المفضلة', 'Favourites'],
};
export const t = (k) => (S[k] ? S[k][lang() === 'en' ? 1 : 0] : k);
export function setLang(l) {
  l = l === 'en' ? 'en' : 'ar';
  document.documentElement.lang = l; document.documentElement.dir = l === 'en' ? 'ltr' : 'rtl';
  try { localStorage.setItem('tbox-lang', l); } catch {}
}
