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
