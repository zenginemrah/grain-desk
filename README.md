# Grain Desk · Tahıl Masası

A browser-based grain trading desk simulator: buy FOB wheat cargoes, hedge them with Euronext/CBOT futures, options and EUR/USD forwards, ship them and sell CFR. Opens in English; switch to Turkish with the **TR** button.

Prices, freight, distances and events are fictional and for teaching only.

Two products share one account and clock: **Wheat** (Euronext anchor, CBOT secondary) and **Corn** (CBOT anchor, Euronext corn secondary); switch with the Wheat | Corn tabs in the header.

Static site: `index.html` + `map.js` + `dash.js` + product modules in `products/`, no build step. Progress is saved in the browser (localStorage). See `ARCH.md` for the engine/product-module design and `tests/` for the automated checks.

## Install as a desktop app

Open https://zenginemrah.github.io/grain-desk/ in Chrome or Edge and click the install icon at the right end of the address bar (or menu → "Install Grain Desk"). It then opens in its own window, gets a desktop/Start menu shortcut, and works offline.
