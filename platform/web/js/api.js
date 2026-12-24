// Thin JSON client for /api. Errors carry the server's message; an aborted request has code 'aborted'.
import { tx } from './util.js';
export class ApiError extends Error { constructor(msg, status, code, data = {}) { super(msg); this.status = status; this.code = code; this.data = data; } }

export async function api(path, { method = 'GET', body, raw, signal, cache } = {}) {
  const opt = { method, headers: {}, credentials: 'same-origin', signal, cache };
  if (raw) { opt.body = raw; opt.headers['Content-Type'] = raw.type || 'application/octet-stream'; }
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  let r, data;
  try { r = await fetch('/api' + path, opt); data = await r.json().catch((e) => { if (e.name === 'AbortError') throw e; return {}; }); }
  catch (e) { throw e.name === 'AbortError' ? new ApiError('aborted', 0, 'aborted') : new ApiError(tx('مفيش إنترنت، جرّب تاني', 'No connection, try again'), 0, 'offline'); }
  if (!r.ok) throw new ApiError(data.error || tx('حصلت مشكلة', 'Something went wrong'), r.status, data.code, data);
  return data;
}
export const get = (p, o) => api(p, o);
export const post = (p, body) => api(p, { method: 'POST', body });
export const put = (p, body) => api(p, { method: 'PUT', body });
export const patch = (p, body) => api(p, { method: 'PATCH', body });
export const del = (p) => api(p, { method: 'DELETE' });
