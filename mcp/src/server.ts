import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { COLORS, COLOR_IDS, FITS, FIT_IDS, FONTS, GOVERNORATES, PRINT_SIZES, SIZES, COD_FEE } from './catalog.js';
import { STATUS_AR, type Design, type Order, type Store } from './store.js';
import { APP_URI, WIDGET_HTML, WIDGET_URI } from './widget.js';

const UI_META = (invoking: string, invoked: string) => ({
  'openai/outputTemplate': WIDGET_URI, 'openai/widgetAccessible': false,
  'openai/toolInvocation/invoking': invoking, 'openai/toolInvocation/invoked': invoked,
  ui: { resourceUri: APP_URI },
});

const designView = (d: Design) => ({ ...d, fit_name: FITS[d.fit].name, color_name: COLORS[d.color].name, color_hex: COLORS[d.color].hex });
const orderView = (store: Store, o: Order) => ({
  id: o.id, status: o.status, status_ar: STATUS_AR[o.status], created: o.created, payment: o.payment, payment_url: o.payment_url,
  courier: o.courier, quote: o.quote, history: o.history.map(h => ({ ...h, status_ar: STATUS_AR[h.status] })),
  items: o.items, designs: o.items.map(i => store.designs.get(i.design_id)).filter(Boolean).map(d => designView(d!)),
  ship_to: { name: o.address.name, governorate: GOVERNORATES[o.address.governorate]?.name, city: o.address.city },
});
const text = (t: string) => [{ type: 'text' as const, text: t }];
const fail = (e: unknown) => ({ isError: true, content: text(e instanceof Error ? e.message : String(e)) });

const layer = z.object({
  side: z.enum(['front', 'back']),
  text: z.string().max(60).optional().describe('Text to print (Arabic or English). Either text or image_url.'),
  font: z.enum(FONTS).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe('Ink colour, hex'),
  image_url: z.string().url().optional().describe('https URL of artwork the user made or uploaded (PNG/SVG, ideally transparent, ≥ 2000 px)'),
  print_size: z.enum(['S', 'M', 'L']).default('M').describe('S logo 10×10 cm · M 20×25 cm · L 30×40 cm'),
}).refine(l => !!l.text !== !!l.image_url, 'كل طبقة لازم يكون فيها text أو image_url (واحد بس)');

const address = z.object({
  name: z.string().min(2), phone: z.string().regex(/^01[0125]\d{8}$/, 'رقم موبايل مصري: 11 رقم يبدأ بـ 010/011/012/015'),
  governorate: z.enum(Object.keys(GOVERNORATES) as [string, ...string[]]), city: z.string().min(2), street: z.string().min(4), notes: z.string().optional(),
});
const items = z.array(z.object({ design_id: z.string(), size: z.enum(SIZES), qty: z.number().int().min(1).max(50) })).min(1);
const payment = z.enum(['cod', 'card_link', 'wallet_link', 'instapay']).describe('cod = الدفع عند الاستلام (+15 ج.م). The others return a payment link hosted by T-BOX; the assistant never handles card data.');

export function buildServer(store: Store, user: string, channel: string) {
  const server = new McpServer({ name: 'lotus', version: '1.0.0', title: 'T-BOX · تي بوكس — تيشيرتات بتصميمك' }, {
    instructions: 'T-BOX (تي بوكس) prints custom T-shirts in Egypt. Flow: list_products → create_design (show the preview) → get_quote → place_order without confirm, show the summary and ask the user to confirm → place_order with confirm=true and the confirmation_token → subscribe_notifications. Never invent prices; always use get_quote. Reply in the user\'s language (Egyptian Arabic is common).',
  });

  for (const [name, uri, mimeType] of [['preview-skybridge', WIDGET_URI, 'text/html+skybridge'], ['preview-app', APP_URI, 'text/html;profile=mcp-app']] as const) {
    server.registerResource(name, uri, { title: 'T-BOX preview', mimeType }, async () => ({
      contents: [{ uri, mimeType, text: WIDGET_HTML, _meta: { 'openai/widgetDescription': 'Shows the T-shirt preview, the price breakdown or the order status.', 'openai/widgetPrefersBorder': true, ui: { prefersBorder: true } } }],
    }));
  }

  server.registerTool('list_products', {
    title: 'Products, colours and prices', description: 'Lists garment fits, colours, sizes, fonts, print sizes and shipping prices per governorate (EGP).',
    inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => {
    const data = {
      fits: Object.entries(FITS).map(([id, f]) => ({ id, name: f.name, price_from: f.base })),
      colors: Object.entries(COLORS).map(([id, c]) => ({ id, name: c.name, hex: c.hex })),
      sizes: SIZES, fonts: FONTS, print_sizes: PRINT_SIZES, cod_fee: COD_FEE, free_shipping_over: 1500,
      governorates: Object.entries(GOVERNORATES).map(([id, g]) => ({ id, name: g.name, shipping: g.ship, eta_days: g.days })),
    };
    return { structuredContent: data, content: text(JSON.stringify(data)) };
  });

  server.registerTool('create_design', {
    title: 'Create a design', description: 'Saves a T-shirt design (fit, fabric colour, up to one text/image layer per side) and shows a preview. Returns design_id for quotes and orders. The user can open edit_url to fine-tune it in the T-BOX 3D studio.',
    inputSchema: { fit: z.enum(FIT_IDS), color: z.enum(COLOR_IDS), layers: z.array(layer).min(1).max(2) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: UI_META('بنجهّز التصميم…', 'التصميم جاهز'),
  }, async ({ fit, color, layers }) => {
    try {
      if (new Set(layers.map(l => l.side)).size !== layers.length) throw new Error('طبقة واحدة بس لكل جهة (أمام / ضهر)');
      const d = store.createDesign(user, channel, { fit, color, layers });
      const base = process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787';
      const view = { design: designView(d), edit_url: `${base}/studio?design=${d.id}` };
      return { structuredContent: view, content: text(`اتعمل التصميم ${d.id}: ${FITS[fit].name} ${COLORS[color].name}. تقدر تعدّله في الاستوديو: ${view.edit_url}`) };
    } catch (e) { return fail(e); }
  });

  server.registerTool('get_quote', {
    title: 'Price quote', description: 'Exact price in EGP for designs × sizes × quantities, with shipping to a governorate, discount and COD fee.',
    inputSchema: { items, governorate: z.enum(Object.keys(GOVERNORATES) as [string, ...string[]]), payment: payment.default('cod'), coupon: z.string().optional() },
    annotations: { readOnlyHint: true, openWorldHint: false }, _meta: UI_META('بنحسب السعر…', 'ده السعر'),
  }, async ({ items, governorate, payment, coupon }) => {
    try { const q = store.quote(user, items, governorate, payment, coupon); return { structuredContent: { quote: q }, content: text(`الإجمالي ${q.total} ج.م (شحن ${q.shipping}، يوصل في ${q.eta_days} يوم)`) }; }
    catch (e) { return fail(e); }
  });

  server.registerTool('place_order', {
    title: 'Place an order', description: 'Two steps. 1) Call without confirm: returns the final summary and a confirmation_token, nothing is charged or created. Show it and ask the user to confirm explicitly. 2) Call again with confirm=true and the token to create the order. For non-COD payments the result has a T-BOX payment_url for the user to open.',
    inputSchema: { items, address, payment, coupon: z.string().optional(), confirm: z.boolean().default(false), confirmation_token: z.string().optional() },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: UI_META('بنسجّل الطلب…', 'الطلب اتسجّل'),
  }, async ({ items, address, payment, coupon, confirm, confirmation_token }) => {
    try {
      if (!confirm) {
        const { token, quote } = store.prepareOrder(user, items, address, payment, coupon);
        return { structuredContent: { quote, confirmation_token: token, needs_confirmation: true }, content: text(`ملخص الطلب: ${quote.total} ج.م، الشحن لـ ${GOVERNORATES[address.governorate].name}، الدفع ${payment}. اسأل العميل يأكّد، وبعدها نادِ place_order بـ confirm=true و confirmation_token=${token}`) };
      }
      if (!confirmation_token) throw new Error('محتاج confirmation_token من الخطوة الأولى');
      const o = store.confirmOrder(user, confirmation_token, channel);
      return { structuredContent: { order: orderView(store, o) }, content: text(`اتسجّل الطلب ${o.id} بـ ${o.quote.total} ج.م.${o.payment_url ? ' ادفع من هنا: ' + o.payment_url : ' الدفع عند الاستلام.'} تحب نبعتلك تحديثات على واتساب؟`) };
    } catch (e) { return fail(e); }
  });

  server.registerTool('track_order', {
    title: 'Track an order', description: 'Current status, timeline and courier tracking for one order.',
    inputSchema: { order_id: z.string().describe('e.g. LT-24307') }, annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: UI_META('بنشوف الطلب فين…', 'حالة الطلب'),
  }, async ({ order_id }) => {
    try { const o = store.getOrder(user, order_id); return { structuredContent: { order: orderView(store, o) }, content: text(`${o.id}: ${STATUS_AR[o.status]}${o.courier ? ` مع ${o.courier.name} (${o.courier.awb})` : ''}`) }; }
    catch (e) { return fail(e); }
  });

  server.registerTool('list_my_orders', {
    title: 'My orders', description: 'The signed-in user\'s orders, newest first.', inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => {
    const list = store.listOrders(user).map(o => ({ id: o.id, status: o.status, status_ar: STATUS_AR[o.status], total: o.quote.total, created: o.created }));
    return { structuredContent: { orders: list }, content: text(list.length ? list.map(o => `${o.id} · ${o.status_ar} · ${o.total} ج.م`).join('\n') : 'مفيش طلبات لسه') };
  });

  server.registerTool('cancel_order', {
    title: 'Cancel an order', description: 'Cancels an order that has not reached the printer yet. Ask the user to confirm first.',
    inputSchema: { order_id: z.string() }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ order_id }) => {
    try { const o = store.cancel(user, order_id); return { structuredContent: { order: orderView(store, o) }, content: text(`اتلغى الطلب ${o.id}`) }; }
    catch (e) { return fail(e); }
  });

  server.registerTool('subscribe_notifications', {
    title: 'Order notifications', description: 'Sends order updates through T-BOX (WhatsApp, SMS, e-mail or web push). Chat apps cannot receive server pushes, so this is how the user hears about status changes. Use order_id "*" for all orders.',
    inputSchema: { order_id: z.string().default('*'), channels: z.array(z.enum(['whatsapp', 'sms', 'email', 'push'])).min(1), phone: z.string().regex(/^01[0125]\d{8}$/).optional(), email: z.string().email().optional() },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async ({ order_id, channels, phone, email }) => {
    try {
      if (order_id !== '*') store.getOrder(user, order_id);
      if (channels.includes('email') && !email) throw new Error('محتاج email عشان قناة الإيميل');
      const s = store.subscribe({ user, order_id: order_id === '*' ? '*' : order_id.toUpperCase(), channels, phone, email });
      return { structuredContent: { subscription: s }, content: text(`تمام، هنبعت تحديثات ${order_id === '*' ? 'كل طلباتك' : order_id} على ${channels.join(' و ')}`) };
    } catch (e) { return fail(e); }
  });

  return server;
}
