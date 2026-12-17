// Notifications go out through T-BOX's own channels, never through the chat app:
// ChatGPT and Claude cannot be woken up by a server, so status changes are pushed to
// WhatsApp (Business API), SMS, e-mail or web push, and the user can ask the assistant
// with track_order any time.
import { STATUS_AR, type Order, type Status, type Store } from './store.js';

export interface Outbox { channel: string; to: string; text: string; at: string; order: string; }
export const outbox: Outbox[] = [];

const NOTIFY_ON: Status[] = ['confirmed', 'printing', 'ready_to_ship', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'];

export function wireNotifications(store: Store, send: (m: Outbox) => Promise<void> = async m => { console.log('[notify]', m.channel, m.to, m.text); }) {
  store.listeners.push((o: Order, prev) => {
    if (prev === o.status || !NOTIFY_ON.includes(o.status)) return;
    const subs = store.subs.filter(s => s.user === o.user && (s.order_id === o.id || s.order_id === '*'));
    for (const s of subs) for (const ch of s.channels) {
      const to = ch === 'email' ? s.email : ch === 'push' ? o.user : s.phone ?? o.address.phone;
      if (!to) continue;
      const track = o.courier ? ` · تتبّع: ${o.courier.tracking_url}` : '';
      const m: Outbox = { channel: ch, to, order: o.id, at: new Date().toISOString(), text: `T-BOX: طلبك ${o.id} ${STATUS_AR[o.status]}${track}` };
      outbox.push(m); void send(m);
    }
  });
}
