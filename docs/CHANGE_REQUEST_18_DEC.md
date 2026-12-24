# Change request, 18 Dec: features and shared contract

Source: client PDF "T-Box: Client Changes, from Dec 18's Meeting". Branch: `development`. Product code: `platform/`.

| # | Feature | Requirement | Owner |
|---|---|---|---|
| F1 | One-screen studio | Whole studio fits a phone screen, no scrolling, adapts to every size. Scrolling only in the add-to-cart step | Studio |
| F2 | Symbol slider | Vertical movement picks the category, horizontal picks the symbol in it | Studio |
| F3 | Print areas | front, back, sleeves, sleeve edges, collar carry symbols and every picture shows them | Rendering + Server + Studio |
| F4 | Model pictures | Swipe by hand, or auto-change every 3 s. Touching pauses the timer | Studio |
| F5 | Minimal design | The simplest possible thing, inspired by mymayz.com | Studio + Admin |
| F6 | Share by link | No videos. Link opens the design with all details; recipient edits their own copy | Server + Studio |
| F7 | Order codes | Codes for model, material, cut, color… Convention TBD, so configurable | Server + Admin |
| F8 | Color game | Always easy. Winning gives a 20% coupon. Limits TBD, so configurable | Game + Server + Admin |
| F9 | Admin | Matches the new studio design | Admin |
| F10 | Scope | Missions and leveling removed. Website only: no PWA, no apps | Studio + Game |
| Q | Quality | Performance, animation, database, security | everyone, in their own files |

## Data contract

`web/shared/areas.js` is the source of truth for areas (`front back sleeve_l sleeve_r cuff_l cuff_r collar`) and pictures (`front left back right`).
`config = { fit, color, fabric, sides: { [area]: { layers: Layer[] } } }`. Missing areas mean empty (old orders and saved designs keep working). Server output always contains all areas.
`/api/catalog` `pricing` gains `area_prices: { sleeve, cuff, collar }` (setting `area_prices`, provisional 40/25/25 EGP), passed to `unitPrice` as `areaPrices`.

## Rendering contract (`render2d.js`, `compose.js`, `render3d.js`)

- `loadMock(fit)` → mock. `loadMock(fit, views?)` may load a subset; the rest load lazily.
- `paint(canvas, mock, view, hex, sides, onMissing, { dpr, bg })` → map. `view` is a picture id, `sides` is `config.sides`; every area visible in that picture is drawn.
- `areaTransform(mock, view, area)` → `{ a, b, c, d, e, f }`, the affine from area cm (origin at the area centre, y down) to mockup pixels, or `null` when that area cannot be edited in that picture. With `map = { k, ox, oy }`, canvas px = `ox + k * mx`, `oy + k * my`.
- `thumb(mock, view, hex, sides, w, h)` → canvas. `sideCanvas(layers, ppcm, onMissing, areaId = 'front')`. `printFile(layers, areaId)`.
- `three.setPrints(sides)`, `three.face(view)`; `setFit`, `setColor`, `dispose` unchanged.

## API contract

- `POST /api/shares { config, size?, name? }` → `{ code, url }`. `GET /api/shares/:code` → `{ code, name, size, config }`. No owner data is ever returned. Snapshot: later edits by the owner do not change it.
- `GET /s/:code` → page with Open Graph tags that sends people to `/#/studio?share=CODE`.
- `POST /api/game/matches` (sign-in required) → `{ match }` (opaque token). `POST /api/game/matches/finish { match, rank }` → `{ won, coupon: { code, pct, expires_at } | null, reason? }`. Coupon only for rank 1.
- `GET /api/game` → `{ enabled, pct, signed_in, attempts_left, coupons_left, coupons: [{ code, pct, expires_at, used }] }` (`null` = no limit; `coupons_left` 0 = customer limit reached). Expired coupons are left out.
- Setting `game_coupon`: `{ enabled: true, pct: 20, attempts_per_day: null, coupons_per_customer: null, valid_days: null }`; `null` = the client has not set a limit. Every won coupon is single-use and belongs to its winner.
- `POST /api/orders` accepts optional integer `total` (what the customer saw). If it is not the computed total → 409 `{ error, code: 'price_changed', total, subtotal, discount, shipping, cod_fee }`; nothing is written and the coupon is not used.
- Any call that takes a `config` may answer 400 `{ error, code, ref }` (`ref` = upload id): `photo_login` = the photo belongs to an account and nobody is signed in; `photo_gone` = rejected or missing.
- `AREAS[].min` (`areas.js`) = smallest layer width in cm; the server refuses less.
- `GET /api/designs/:id.svg` is `no-cache` + ETag: replaced artwork shows at once, unchanged artwork is a 304.
- Order items gain `code` (stored when the order is placed). Setting `order_code_template`, default `{model}-{cut}-{material}-{color}-{size}-{print}`.
  `PATCH /api/admin/catalog/:table/:id` accepts `code` (fabrics, colors, sizes) and `code_model`, `code_cut` (fits). `GET /api/admin/catalog` returns them plus `sizes`. `GET /api/admin/order-code/preview?template=` → `{ code }`.
- `PATCH /api/admin/settings` accepts `area_prices`, `game_coupon`, `order_code_template`.

## Design tokens (`app.css :root`)

White page, black ink, one warm sand accent; thin 1px lines, no gradients, no shadows, no glow, generous space, small radius. Light only.
`--bg #fff · --card #fff · --ink #111 · --mute #6f6a62 · --line #e8e4dc · --stage #f6f4f0 · --soft #f6f4f0 · --sand #cbbfa9 · --acc #7a6a4d · --good · --bad · --warn · --r 6px · --font Alexandria`.
Primary button `.btn.primary` = ink background, white text. `.btn.gold` stays as an alias of primary until every page has moved.
Motion: 150–250 ms, `transform`/`opacity` only, and everything honours `prefers-reduced-motion`.

## Waiting for the client

Order code convention · coupon limits (attempts, coupons per customer, expiry) · prices of the new print areas.
