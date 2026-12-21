// Messages to customers. Today they go to the server log; plug a provider in `send`
// (WhatsApp Cloud API, an SMS gateway…) and keep the texts here.
const STATUS_AR: Record<string, string> = {
  pending_payment: 'مستني الدفع', new: 'اتأكد', printing: 'بيتطبع', ready: 'جاهز للشحن', shipped: 'اتشحن', delivered: 'اتسلّم', cancelled: 'اتلغى',
};
export const statusAr = (s: string) => STATUS_AR[s] || s;

async function send(phone: string, text: string) {
  // TODO(provider): WhatsApp utility template / SMS. Keep this non-blocking.
  console.log(`[notify → ${phone}] ${text}`);
}
export const notify = {
  otp: (phone: string, code: string) => send(phone, `كود الدخول لتي بوكس: ${code} (صالح ٥ دقايق). ماتديهوش لحد.`),
  order: (phone: string, code: string, status: string, extra = '') => send(phone, `T-BOX: طلبك ${code} ${statusAr(status)}.${extra ? ' ' + extra : ''}`),
};
