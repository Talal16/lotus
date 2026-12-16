// Streamable HTTP entry point. Stateless: a fresh McpServer per request, user taken from the OAuth token.
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { mcpAuthMetadataRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type { OAuthTokenVerifier } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { buildServer } from './server.js';
import { Store, type Status } from './store.js';
import { wireNotifications, outbox } from './notify.js';
import { shareRouter, ShareStore } from './share.js';
import { tiktokRouter, wireTikTok, tiktokOutbox } from './tiktok.js';

const PORT = Number(process.env.PORT ?? 8787);
const BASE = new URL(process.env.PUBLIC_BASE_URL ?? `http://localhost:${PORT}`);
const MCP_URL = new URL('/mcp', BASE);
const ISSUER = process.env.AUTH_ISSUER;                 // LOTUS account server (OAuth 2.1 + PKCE + dynamic client registration)
const INTROSPECT = process.env.AUTH_INTROSPECTION_URL;  // RFC 7662 endpoint on that server
const DEV_TOKENS = Object.fromEntries((process.env.LOTUS_DEV_TOKENS ?? '').split(',').filter(Boolean).map(p => p.split(':') as [string, string]));

export const store = new Store();
wireNotifications(store);
wireTikTok(store);

const verifier: OAuthTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    if (DEV_TOKENS[token]) return { token, clientId: 'dev', scopes: ['orders'], expiresAt: Math.floor(Date.now() / 1000) + 3600, extra: { sub: DEV_TOKENS[token] } };
    if (!INTROSPECT) throw new Error('invalid token');
    const r = await fetch(INTROSPECT, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${process.env.AUTH_CLIENT_ID}:${process.env.AUTH_CLIENT_SECRET}`).toString('base64') }, body: new URLSearchParams({ token }) });
    const j = await r.json() as { active?: boolean; sub?: string; client_id?: string; scope?: string; exp?: number; aud?: string | string[] };
    if (!j.active || !j.sub) throw new Error('invalid token');
    const aud = Array.isArray(j.aud) ? j.aud : j.aud ? [j.aud] : [];
    if (aud.length && !aud.includes(MCP_URL.href)) throw new Error('token not issued for this server');
    return { token, clientId: j.client_id ?? 'unknown', scopes: (j.scope ?? '').split(' ').filter(Boolean), expiresAt: j.exp ?? Math.floor(Date.now() / 1000) + 300, extra: { sub: j.sub } };
  },
};

export const app = express();
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);
export const shares = new ShareStore();
app.use(shareRouter(shares));
app.use(tiktokRouter()); // TikTok Events API relay for the pixel (consented web events only) // public share & vote API (no login); mounted before the global JSON parser
app.use(express.json({ limit: '1mb' }));

if (ISSUER) app.use(mcpAuthMetadataRouter({
  oauthMetadata: { issuer: ISSUER, authorization_endpoint: `${ISSUER}/oauth/authorize`, token_endpoint: `${ISSUER}/oauth/token`, registration_endpoint: `${ISSUER}/oauth/register`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'] },
  resourceServerUrl: MCP_URL, scopesSupported: ['orders'], resourceName: 'LOTUS',
}));

const auth = requireBearerAuth({ verifier, requiredScopes: ['orders'], resourceMetadataUrl: ISSUER ? getOAuthProtectedResourceMetadataUrl(MCP_URL) : undefined });
const channelOf = (clientId: string, ua = '') => /openai|chatgpt/i.test(clientId + ua) ? 'chatgpt' : /claude|anthropic/i.test(clientId + ua) ? 'claude' : 'mcp';

app.post('/mcp', auth, async (req, res) => {
  const user = String(req.auth!.extra!.sub);
  const server = buildServer(store, user, channelOf(req.auth!.clientId, req.get('user-agent')));
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { void transport.close(); void server.close(); });
  try { await server.connect(transport); await transport.handleRequest(req, res, req.body); }
  catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'internal error' }, id: null }); }
});
app.get('/mcp', (_req, res) => res.status(405).set('Allow', 'POST').end());
app.delete('/mcp', (_req, res) => res.status(405).set('Allow', 'POST').end());

// Internal: print-partner portal, payment webhook and courier adapters move orders along. Not exposed to the chat apps.
app.post('/internal/orders/:id/status', (req, res) => {
  if (!process.env.INTERNAL_KEY || req.get('x-internal-key') !== process.env.INTERNAL_KEY) return void res.status(401).end();
  try { const o = store.setStatus(req.params.id, req.body.status as Status, req.body.note, req.body.courier); res.json({ id: o.id, status: o.status }); }
  catch (e) { res.status(400).json({ error: String(e) }); }
});
app.get('/internal/outbox', (req, res) => {
  if (!process.env.INTERNAL_KEY || req.get('x-internal-key') !== process.env.INTERNAL_KEY) return void res.status(401).end();
  res.json(outbox.slice(-50));
});
app.get('/internal/tiktok-outbox', (req, res) => {
  if (!process.env.INTERNAL_KEY || req.get('x-internal-key') !== process.env.INTERNAL_KEY) return void res.status(401).end();
  res.json(tiktokOutbox.slice(-50));
});
app.get('/healthz', (_req, res) => res.json({ ok: true }));

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!)) {
  app.listen(PORT, () => console.log(`LOTUS MCP on ${MCP_URL.href}${ISSUER ? '' : '  (dev auth: LOTUS_DEV_TOKENS)'}`));
}
