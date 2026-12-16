# lotus-mcp

MCP server that lets people design, order, track and get notified about LOTUS T-shirts from ChatGPT and Claude.
Design and rationale: [../docs/MCP.md](../docs/MCP.md).

```
src/catalog.ts   fits, colours, print sizes, shipping per governorate (EGP)
src/store.ts     mock backend: designs, quotes, two-step orders, status changes
src/notify.ts    WhatsApp / SMS / e-mail / push fan-out on status change
src/widget.ts    in-chat preview card (ChatGPT Apps SDK + MCP Apps)
src/server.ts    the 8 tools
src/http.ts      Streamable HTTP (stateless), OAuth resource server, internal status endpoint
test/e2e.ts      real MCP client over HTTP, 20 checks
```

```bash
npm install && npm test
LOTUS_DEV_TOKENS=dev-token:user-dev npm run dev     # http://localhost:8787/mcp, Bearer dev-token
```

## Share & vote API

Public, no login. Mounted in the same server (`src/share.ts`), tested by `test/share.ts` (`npm test` runs both suites).

| Method | Path | What |
|---|---|---|
| POST | `/api/polls` | `{question, by?, designs:[{name,fit,col,front,back,ps,thumb?}] (1–4)}` → `{id, url, ownerToken}` |
| GET | `/api/polls/:id` | poll + results; with header `x-voter` also `myVote` |
| POST | `/api/polls/:id/vote` | header `x-voter` (random hex id kept in the voter's browser), body `{fav, stars, reaction, website}` |
| POST | `/api/polls/:id/close` | header `x-owner: <ownerToken>` |
| GET | `/api/polls/:id/thumb/:i` | design thumbnail (for the Open Graph preview) |
| GET | `/p/:id` | share link: HTML with Open Graph tags, then redirects to `LOTUS_VOTE_PAGE?id=` |

Abuse controls: one vote per voter id (re-voting replaces it), at most 8 voter ids per network per poll, 40 votes / 10 min per network, 20 new polls / hour per network, a honeypot field, and only a salted, daily-rotated IP hash is stored. Polls live in memory in this reference server; production keeps them in the main database.
