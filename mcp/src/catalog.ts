// Product catalogue and pricing (EGP). Mirrors the storefront demo; the real values come from the T-BOX backend.
export const FITS = {
  regular: { name: 'عادي', base: 350 },
  oversize: { name: 'أوفر سايز', base: 420 },
  slim: { name: 'سليم', base: 350 },
  crop: { name: 'كروب', base: 330 },
  longsleeve: { name: 'كم طويل', base: 450 },
  polo: { name: 'بولو', base: 520 },
  hoodie: { name: 'هودي', base: 750 },
} as const;
export type Fit = keyof typeof FITS;
export const FIT_IDS = Object.keys(FITS) as [Fit, ...Fit[]];

export const COLORS = {
  white: { name: 'أبيض', hex: '#f4f3ef' },
  black: { name: 'أسود', hex: '#1d1d1f' },
  navy: { name: 'كحلي', hex: '#1c2a48' },
  sand: { name: 'بيج', hex: '#d8c7a6' },
  olive: { name: 'زيتي', hex: '#5b6146' },
  sky: { name: 'سماوي', hex: '#a9c8e8' },
  maroon: { name: 'نبيتي', hex: '#6b2430' },
} as const;
export type Color = keyof typeof COLORS;
export const COLOR_IDS = Object.keys(COLORS) as [Color, ...Color[]];

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
export const FONTS = ['Cairo', 'Lalezar', 'Reem Kufi', 'Amiri', 'Inter'] as const;

// print area per side: S 10×10 cm (logo), M 20×25, L 30×40
export const PRINT_SIZES = { S: { cm: '10 × 10', price: 0 }, M: { cm: '20 × 25', price: 60 }, L: { cm: '30 × 40', price: 120 } } as const;
export type PrintSize = keyof typeof PRINT_SIZES;

export const GOVERNORATES: Record<string, { name: string; ship: number; days: string }> = {
  cairo: { name: 'القاهرة', ship: 60, days: '1-2' }, giza: { name: 'الجيزة', ship: 60, days: '1-2' },
  alexandria: { name: 'الإسكندرية', ship: 70, days: '2-3' }, qalyubia: { name: 'القليوبية', ship: 65, days: '2-3' },
  dakahlia: { name: 'الدقهلية', ship: 80, days: '2-4' }, sharqia: { name: 'الشرقية', ship: 80, days: '2-4' },
  gharbia: { name: 'الغربية', ship: 80, days: '2-4' }, monufia: { name: 'المنوفية', ship: 80, days: '2-4' },
  beheira: { name: 'البحيرة', ship: 80, days: '2-4' }, ismailia: { name: 'الإسماعيلية', ship: 80, days: '2-4' },
  suez: { name: 'السويس', ship: 80, days: '2-4' }, port_said: { name: 'بورسعيد', ship: 80, days: '2-4' },
  fayoum: { name: 'الفيوم', ship: 85, days: '3-4' }, beni_suef: { name: 'بني سويف', ship: 85, days: '3-4' },
  minya: { name: 'المنيا', ship: 95, days: '3-5' }, assiut: { name: 'أسيوط', ship: 95, days: '3-5' },
  sohag: { name: 'سوهاج', ship: 95, days: '3-5' }, qena: { name: 'قنا', ship: 95, days: '3-5' },
  luxor: { name: 'الأقصر', ship: 100, days: '3-5' }, aswan: { name: 'أسوان', ship: 100, days: '4-6' },
  red_sea: { name: 'البحر الأحمر', ship: 110, days: '4-6' }, matrouh: { name: 'مطروح', ship: 110, days: '4-6' },
};
export const COD_FEE = 15;

export const COUPONS: Record<string, { pct: number; note: string }> = {
  TBOX10: { pct: 10, note: 'خصم ١٠٪ لأول طلب' },
  LOTUS10: { pct: 10, note: 'خصم ١٠٪ لأول طلب (الكود القديم من أيام LOTUS)' },
};
