# Grain Desk architecture (multi-product engine)

Static site, no build step. Load order (index.html):

```
products/wheat.js   -> window.PRODUCTS.wheat
products/corn.js    -> window.PRODUCTS.corn
map.js, dash.js     -> views (read the active product)
<script> engine     -> index.html "MOTOR" section + UI
```

The page works opened directly as `index.html` (file:// or any static server) and inside a
Claude artifact (`window.claude` storage, falling back to `localStorage`).

## 1. One account, several books

```
R (persisted root, v:2)
├─ account: v start day seq saveSeq cash margin log eqHist over scn fills deals
│            FX fxOpen fxTarget fxMult active ast{interest,peak,maxDD,hints}
└─ prods: { wheat: {market + book}, corn: {market + book} }
          market: X carry cb cbCarry fIdx hx hs B offers bids ent ...
          book:   cargos fut opt fwd unalloc st (per-product stats) tut (lesson state) ...
```

`S` is a Proxy (`SP`). Keys in `ACCT_KEYS` read and write `R`; every other key goes to
`R.prods[CUR]`. Engine code written for one product (`S.cargos`, `S.X`, `S.cash`) runs
unchanged for either product.

### Context swap

`useProduct(id)` sets `CUR` and copies the module tables into the engine globals:
`PM, BU, ORIG, DEST, DIST, INST, EVENTS, SCN, REF_USD, ANCHOR, SECOND, DYN, LIMIT_NOP,
LIMIT_GROSS, TUT, LESSONS, LESSON_META, GLOSS, LAB_SC, rnd`.

Helpers:

- `withProduct(id, fn)` runs `fn` in another product's context and then restores the previous one.
- `eachProduct(fn)` runs `fn` for every product in `PRODUCT_ORDER`.
- `sumProducts(fn)` adds up what `fn` returns for each product.

The UI only ever renders `CUR`. `R.active` persists the selected tab.
`setProduct(id)` / `onProductChange()` switch the context, re-apply static strings, rebuild the map
geometry (`window.mapProduct()`) and re-render.

### Shared vs per product

| shared (account) | per product |
|---|---|
| cash, exchange margin (sum of books), equity, P&L, interest (charged once per day), date/day, EUR/USD, FX forwards, log, fills, deals, eqHist, scenario, peak/maxDD | market levels, curve, basis, offers/bids, cargos, futures/options, NOP + gross limits and breach stats (`S.st`), tutorial state (`S.tut`) |

- Log entries carry `p:<product>`; account-level lines (interest, bank line, equity) carry `p:null`.
- `recFill` / `recDeal` tag `p:CUR`.
- The ledger filters on these tags. Equity, commitments and margin are summed with `sumProducts`.

### Random streams (why wheat is numerically identical)

- The first product in `PRODUCT_ORDER` (wheat, `FX_DRIVER`) uses `Math.random`. It is captured at load as `ACCT_RNG`.
- Every other product gets its own `mulberry32` stream, seeded from `crypto`.
- EUR/USD draws (`newTargets`, `stepTick`) happen only while `CUR===FX_DRIVER`.
- Adding corn therefore never consumes a draw from wheat's sequence. Under a seeded
  `Math.random`, the wheat trajectory matches the single-product baseline (the tests compare every daily snapshot rounded to 6 decimals).
- `cv(id, x)` keeps the baseline float order: EUR instruments use `x*pv*FX`, USD instruments `x*pv`.
- `equity()` adds cash, margin, then each product's futures, options, forwards and cargos in baseline order.
- Known limitation: the corn stream state is not saved. After a reload, corn draws a fresh seed.

### End of day

`endDay()` runs these phases in order:

1. `eachProduct(endDayA)`: settle futures, expiries, forwards, cargo finance.
2. Interest, charged once on the account.
3. `eachProduct(endDayB)`: limit checks, per-product stats, price history.
4. `S.day++`.
5. `eachProduct(endDayC)`: market evolution, targets, scheduled scenario events (only for `scnProd()`), random events, cargos, offers/bids, auto hedge allocation.
6. Account checks: peak/maxDD, `logAcct`, and the scenario check, which runs in `scnProd()`'s context.

The intraday tick interval runs `eachProduct(stepTick)`.

## 2. Product module interface

The full, commented field list is in the header of `products/wheat.js`. In short:

| field | meaning |
|---|---|
| `id`, `order`, `name{tr,en}`, `noun{tr,en,trAcc}` | identity; `order` 0 = FX driver / `Math.random` stream |
| `BU` | bushels per tonne |
| `INST` | instruments `{ad, months, expDay, lotT, im, half, ccy:'EUR'|'USD', pv, unit, unitLong, bu?, kStep}`. Ids must be globally unique, without `-` or `|` (wheat `EUR`, `CBT`; corn `ZC`, `EMA`) |
| `anchor`, `second` | main hedge/option market and secondary futures |
| `price(inst,m,X,FX)` | futures price m months before expiry, from anchor level `X` and curve state `S.carry/S.cb/S.cbCarry` |
| `refUSD(X,FX)`, `REF_USD` | anchor in $/t (basis reference) and origin-beta pivot |
| `DYN`, `init`, `initLevels?(date)` | price dynamics and start levels (`initLevels` for the non-scenario product) |
| `b0(o,m)`, `seasonVol(m)` | seasonal basis and volatility |
| `fxExpo()` | EUR exposure of the book (only EUR positions; the engine adds FX forwards) |
| `ORIG`, `DEST`, `DIST`, `cargoSizes?`, `canalFee?`, `LIMIT_NOP?`, `LIMIT_GROSS?` | physical world and limits |
| `EVENTS`, `SCN` | random events and scenarios (`setup()` returns `{days, brief, goals}`) |
| `TUT`, `LESSONS`, `LESSON_META`, `GLOSS`, `helpHTML()`, `LAB_SC` | teaching content |
| `I18N`, `TXT` | product-specific static strings and prose snippets (`qualShort`, `qualLong`, `fwdLesson`, `fxHint()`) |
| `MAP` | map data (section 4) |
| `pxScale?` | chart and lab scaling for anchor units (corn 2.5) |

Wheat anchors on Euronext (€/t, 50 t lots, EUR) with CBOT wheat (¢/bu) as secondary.
Corn anchors on CBOT corn (`ZC`, ¢/bu, 5,000 bu ≈ 127 t lots, months H K N U Z, USD) with Euronext
corn (`EMA`, €/t, 50 t) as secondary. Corn's EUR exposure therefore comes only from `EMA`
positions and EUR forwards.

The engine converts units through instrument helpers rather than hard-coding wheat:

- `instOf`, `price`, `prevPrice`
- `toUSDt` / `fromUSDt`, `cv`
- `unitOf` / `unitLong`, `AN` / `AU` / `ANte` (anchor name, unit and short name)
- `anchorLots`

### Adding a product

1. Copy `products/corn.js` and give it a new `id`, a higher `order` and unique instrument ids.
2. Keep the data tables (ports, instruments, events, scenarios, texts, map) at the top. Functions
   go at the bottom and only run when called (engine globals are available then, not at load).
3. Add a `<script src="products/x.js">` before `map.js` in index.html and add the file to `CORE` in
   `sw.js` (bump `VERSION`).
4. Run the tests.

## 3. Scenarios, new game, tutorial

- `newGame(prod, scnId|'random'|null)` creates a fresh account (`freshAccount(start)`). Each product gets
  `freshBook()` + `initMarket()`. The scenario's product is activated and its start date is used. The
  other product starts at its defaults (or `initLevels(date)`).
- The "New game" button opens a picker grouped by product, with a random option for each. The
  "Start with / without guide" flow is unchanged.
- The scenario stays bound to its product (`scnProd()`): goals are evaluated there, and the objectives
  card shows the product and offers a "Go to scenario product" button.
- Tutorial / lesson state is `S.tut`, kept separately for each product.

## 4. Map hook

`map.js` and `dash.js` take no product data of their own. `geo()` rebuilds the projection, nodes,
edges, canal, chokepoints, "via" labels and view buttons from `PM.MAP` whenever `CUR`
changes. `window.mapProduct()` forces the rebuild. `mapRoute` / `mapProject` call `geo()`
first.

`MAP` fields:

```
proj:{lon0,lon1,latTop,latBot}
nodes:{key:[lon,lat]}               // every ORIG/DEST key + free waypoints
edges:'A-B C-D ...'                 // undirected graph, shortest path is drawn
canal:['SUEZS','PS']                // edge that carries the canal fee styling
choke:[{id,ad,at,info,straits?}]    // chokepoint markers (straits:true = fog/delay)
via:[{n,all:[nodes]}]               // route captions ("via Suez")
views:{key:{n,box:[w,n,e,s]} | {n,world:true}}, defaultView
```

The wheat map data was moved verbatim from the old `map.js` constants and renders identically.

## 5. Saves

- Key `tahil-masasi-v2` stores `JSON.stringify(R)` with `v:2`. It is written to `localStorage` and, when
  present, to `window.claude` storage (cloud first on boot, `initStore`).
- `parseSave` → `migrate` (old v1 field patches) → `migrateV1` if `v<2`:
  - wraps the wheat book into `prods.wheat` and lifts the account fields;
  - tags old logs, fills and deals `p:'wheat'`;
  - moves interest/peak/maxDD into `ast`.
- `adopt(R)` fills in any missing product (fresh book + market) and repairs fields.
- The old `tahil-masasi-v1` key is read as a fallback and never overwritten.

## 6. Tests

```
cd tests && npm i      # puppeteer-core only; uses system Chrome (CHROME=/usr/bin/google-chrome)
node smoke.js          # exits 1 on any failure
```

`smoke.js` serves the working tree and the baseline (`git show baseline-v17:<file>`, override with
`BASELINE=<ref>`). It checks:

- load without console errors;
- every wheat scenario plus the corn scenario and both random options start;
- **wheat numeric identity**: 8 seeded runs (`tests/lib/trace.js`) trade a full cargo cycle
  (buy, hedge, sell, ship, lift) on both builds and compare every daily snapshot (equity, cash,
  margin, prices, P&L, interest, limits, wheat log count);
- a full corn cycle, including the EUR exposure rules;
- switcher by mouse and keyboard, and all views on both products;
- ledger filter, save/reload, v1 migration, `window.claude` storage;
- every TR/EN string;
- screenshots in `tests/shots/` (1440 px and 390 px, Overview + Desk, wheat + corn).

## 7. Tenders (`tender.js`)

Shared by every product, loaded after the product modules and before the engine; registers `window.TND`.

- State buyers per product (`BUYERS`): wheat OAIC (Algiers, improvement round), GFSA (Jeddah, open), TMO (Mersin, often passes),
  Mostakbal Misr (Damietta, private, nothing published); corn KFA/NOFI (Korea, shipment period by origin), TMO, Mostakbal Misr.
- Sealed C&F offers from the player and 3-5 fictional rival houses (`FIRMS`); lowest price wins; buyer's reserve → pass + re-tender.
- Bonds: bid bond 2 $/t (cash), performance bond 5% on award, released at discharge. `TND.nav()` adds bonds and the
  mark-to-market of an unassigned tender sale to `equity()`; `TND.shortQty()` is subtracted in `nop()`.
- After the award: `allocate` turns a cargo of the contract origin into a sale (`c.sale.tender`); `hold(c)` keeps it in the
  terminal until the shipment period opens or while the port is shut. Missing the deadline → `defaultT` (bond forfeited,
  replacement cost, 2-tender ban). `extend` (GAFTA ladder 0.5/1/1.5%), `declareFM` (7-day notice, cancel after +21 days),
  `banOrigin` (prohibition clause), `insure` (cargo war cover; hits drawn at departure).
- Hooks in the engine: `endDayC` → `TND.day()`, `depart` → `TND.onDepart`, `processCargos` → `tndHold`, hints, goals
  (`tndWin`, `tndDone`, `tndNoDef`), cargo list (war-cover button), help, click handler, workspace tab "Tenders".
- Randomness uses its own stream (`TND.reseed(n)` for tests). `window.TND_OFF=true` disables the system; the wheat identity test
  uses it. Lesson `ihale` and glossary entries are injected into both products.
- Tests: `node tenders.js` (26 checks incl. bots that win the tender scenarios with real offers).
