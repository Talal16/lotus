// Arabic / English text of the game. The language is the one chosen on the site ('tbox-lang').
let l = 'ar'; try { if (localStorage.getItem('tbox-lang') === 'en') l = 'en'; } catch {}
export const EN = l === 'en';
export const nf = (n) => Number(n).toLocaleString(EN ? 'en-EG' : 'ar-EG');
export const clock = (s) => { const p = Math.max(0, Math.floor(s)); return nf(Math.floor(p / 60)) + ':' + (p % 60 < 10 ? nf(0) : '') + nf(p % 60); };
export const pctText = (n) => nf(n) + (EN ? '%' : '٪');
export const dateText = (d) => { const x = new Date(typeof d === 'string' && /^\d{4}-\d\d-\d\d \d/.test(d) ? d.replace(' ', 'T') + 'Z' : d); return isNaN(x) ? '' : x.toLocaleDateString(EN ? 'en-EG' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }); };

const S = {
  title: ['ساحة الألوان', 'Colour Arena'], toStudio: ['الاستوديو', 'Studio'], yourShirt: ['تيشيرتك', 'Your shirt'],
  story: ['١٦ لاعب، وكل واحد معاه رشاش بلونه. لوّن الباقيين وخليك جوّه الدايرة. آخر واحد لسه بلونه يكسب.', 'Sixteen players, each spraying their own colour. Paint the others and stay inside the circle. The last one still in colour wins.'],
  shirtDraft: ['هتلعب بالتيشيرت اللي في الاستوديو', 'You play in your studio shirt'], shirtPlain: ['تيشيرت سادة. صمّم واحد في الاستوديو والعب بيه', 'A plain shirt. Design one in the studio and play in it'],
  paint: ['لون الرش بتاعك', 'Your paint colour'], play: ['يلا نلعب', 'Play'], loading: ['بنجهّز الساحة…', 'Preparing the arena…'],
  helpT: ['صباعك الشمال للحركة، واليمين عشان تبص. الرش بيشتغل لوحده لما حد يبقى قدامك.', 'Left thumb moves, right thumb looks around. You spray automatically when someone is in front of you.'],
  helpM: ['WASD للحركة · الماوس للتصويب · كليك أو Space للرش · Shift للجري · Esc للإيقاف', 'WASD to move · mouse to aim · click or Space to spray · Shift to run · Esc to pause'],
  offer: ['المركز الأول ياخد كوبون خصم {0}', 'First place wins a {0} discount coupon'], left: ['فاضلك {0} محاولة النهارده', 'Attempts left today: {0}'], onlyFirst: ['الكوبون ليك إنت بس، ولطلب واحد', 'The coupon is yours only, for one order'],
  signin: ['لازم تدخل حسابك قبل الماتش عشان لو كسبت تاخد الكوبون. تقدر تلعب من غير حساب، بس من غير كوبون.', 'Sign in before the match to win the coupon. You can play without an account, but without a coupon.'], signinGo: ['ادخل حسابك', 'Sign in'],
  noAttempts: ['خلّصت محاولات الكوبون النهارده. العب براحتك، والكوبون في محاولات بكرة.', 'No coupon attempts left today. You can still play for fun and try again tomorrow.'],
  limit: ['وصلت لأقصى عدد كوبونات. تقدر تلعب براحتك من غير كوبون.', 'You have reached the coupon limit. You can still play for fun.'],
  off: ['العب للمتعة. مفيش كوبونات دلوقتي.', 'Play for fun. There are no coupons right now.'],
  offerFail: ['مقدرناش نوصل للسيرفر، فالماتش هيبقى من غير كوبون.', 'We could not reach the server, so this match would have no coupon.'], retry: ['جرّب تاني', 'Try again'],
  startFail: ['مقدرناش نسجّل الماتش، فمش هيبقى عليه كوبون.', 'We could not register the match, so it would have no coupon.'], noCoupon: ['العب من غير كوبون', 'Play without a coupon'],
  engineFail: ['اللعبة مش شغّالة على المتصفح ده. جرّب متصفح أحدث أو جهاز تاني.', 'The game could not start in this browser. Try a newer browser or another device.'],
  again: ['العب تاني', 'Play again'], design: ['صمّم تيشيرتك', 'Design your shirt'], back: ['رجوع', 'Back'],
  win: ['كسبت! إنت آخر واحد لسه بلونه', 'You won! You are the last one in colour'], lose: ['{0} لوّنك', '{0} painted you'], loseF: ['{0} لوّنتك', '{0} painted you'], loseZone: ['الغيمة بهّتتك', 'The grey cloud got you'], near: ['الكوبون للمركز الأول بس. قربت، جرّب تاني!', 'Only first place wins the coupon. So close, try again!'],
  stats: ['لوّنت {0} · عِشت {1}', 'Painted {0} · survived {1}'],
  getting: ['بنجهّز الكوبون…', 'Getting your coupon…'], prize: ['كوبون خصم {0}', '{0} discount coupon'], until: ['صالح لحد {0}، ولطلب واحد', 'Valid until {0}, for one order'], once: ['لطلب واحد', 'For one order'],
  copy: ['انسخ الكود', 'Copy code'], copied: ['اتنسخ', 'Copied'], use: ['استخدمه', 'Use it'], mine: ['كوبوناتك', 'Your coupons'],
  prizeFail: ['فوزك محفوظ، بس مقدرناش نجيب الكوبون. راجع النت وجرّب تاني.', 'Your win is saved, but we could not get the coupon. Check your connection and try again.'],
  prizeSign: ['فوزك محفوظ. ادخل حسابك وارجع هنا عشان تاخد الكوبون.', 'Your win is saved. Sign in and come back here to get the coupon.'],
  prizeNo: ['الماتش ده مطلعش بكوبون.', 'No coupon was given for this match.'], prizeGuest: ['كسبت من غير حساب، فمفيش كوبون المرة دي. ادخل حسابك قبل الماتش الجاي.', 'You won without an account, so no coupon this time. Sign in before the next match.'], prizeFun: ['الماتش ده كان للمتعة، من غير كوبون.', 'This match was for fun, without a coupon.'],
  paused: ['وقفنا الماتش', 'Match paused'], pausedN: ['مكانك محفوظ', 'Your place is kept'], lost: ['الجرافيكس وقف', 'Graphics stopped'], lostN: ['بنرجّعه… لو طوّل، اقفل برامج تانية.', 'Bringing it back… If it takes long, close other apps.'], resume: ['كمّل', 'Resume'], quit: ['اطلع من الماتش', 'Leave the match'],
  pause: ['إيقاف', 'Pause'], sound: ['الصوت', 'Sound'], fire: ['رُش', 'Spray'], lock: ['اضغط على الشاشة للتصويب بالماوس', 'Click the screen to aim with the mouse'],
  alive: ['فاضل {0}', '{0} left'], kills: ['لوّنت {0}', 'Painted {0}'], closing: ['الغيمة بتقفل {0}', 'Cloud closing {0}'], closes: ['الغيمة بعد {0}', 'Cloud in {0}'], last: ['الدايرة الأخيرة', 'Final circle'],
  drop: ['انزل!', 'Drop in!'], dropN: ['وجّه المظلّة للصناديق المنوّرة', 'Steer towards the bright crates'], landed: ['خد سلاح بسرعة', 'Grab a weapon'], closeT: ['الغيمة بتقفل', 'The cloud is closing'], closeN: ['ادخل الدايرة', 'Get inside the circle'],
  me: ['إنت', 'You'], fPaint: ['{0} لوّن {1}', '{0} painted {1}'], fPaintF: ['{0} لوّنت {1}', '{0} painted {1}'], fPaintMe: ['لوّنت {1}', 'You painted {1}'], fZone: ['الغيمة بهّتت {1}', 'The cloud got {1}'],
  blaster: ['رشاش الألوان', 'Paint blaster'], spray: ['رشّاش الرشّ', 'Splash gun'], brush: ['قنّاصة الفرشاة', 'Brush sniper'], balloon: ['مدفع البلالين', 'Balloon cannon'], shield: ['درع ورنيش +٥٠', 'Varnish shield +50'], water: ['إزازة مية +٤٠', 'Water +40'],
};
export const t = (k, ...a) => (S[k]?.[EN ? 1 : 0] ?? k).replace(/\{(\d)\}/g, (_, i) => a[i] ?? '');

/** Fill the static page: data-t = text, data-l = accessible label. */
export function applyLang() {
  document.documentElement.lang = l; document.documentElement.dir = EN ? 'ltr' : 'rtl'; document.title = 'T-BOX · ' + t('title');
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  for (const e of document.querySelectorAll('[data-l]')) e.setAttribute('aria-label', t(e.dataset.l));
}
export const PAINTS = [['#e53935', 'أحمر', 'Red'], ['#fb8c00', 'برتقالي', 'Orange'], ['#fdd835', 'أصفر', 'Yellow'], ['#43a047', 'أخضر', 'Green'], ['#00acc1', 'تركواز', 'Turquoise'], ['#1e88e5', 'أزرق', 'Blue'], ['#8e24aa', 'بنفسجي', 'Purple'], ['#ec407a', 'بمبي', 'Pink']];
export const BOTS = [['كريم', 'Karim'], ['سارة', 'Sara', 1], ['عمر', 'Omar'], ['ملك', 'Malak', 1], ['يوسف', 'Youssef'], ['نور', 'Nour', 1], ['زياد', 'Ziad'], ['ليلى', 'Laila', 1], ['حمزة', 'Hamza'], ['جنى', 'Jana', 1], ['آدم', 'Adam'], ['فريدة', 'Farida', 1], ['مازن', 'Mazen'], ['هنا', 'Hana', 1], ['سيف', 'Seif']].map((b) => ({ name: b[EN ? 1 : 0], f: !!b[2] }));
