# H9b · What the Bangladeshi market expects

**Status: ◐ built and tested locally (17 Dec 2026); outside accounts open.**

Everything the market research of 16 Dec 2026 found missing, plus new prices. Seven migrations, `20261226090000` to `20261231090000`.

| Part | Backend | Screens |
|---|---|---|
| Serial history, warranty claims, repairs, kisti, used phones | `modules/service`, `modules/kisti`, used goods | `/service`, `/kisti`, `/used-goods` |
| Bank and wallet accounts, loans, quotations, delivery challans, targets and commission, what to reorder | `modules/accounts`, `quotations`, `targets` | `/accounts`, `/quotations`, `/staff/targets`, `/purchases/reorder` |
| Cartons and other units, dealer levels, size charts, more photos, medicine details, held sales on the server, customer screen | `modules/catalogue/product-extras`, `modules/pos/held` | product editor, `/products/units`, `/products/size-charts`, till |
| Owner's full download, Excel, moving in, activity log, all my shops, Simple mode, install as an app, API keys and webhooks | `modules/own-data`, `open-api`, `web-app` | Settings → Data, Menu, API; `/moving`, `/shops`, `/activity` |
| Unfinished orders, order messages, Facebook and TikTok events, product feeds, courier history, SMS campaigns, own WhatsApp number, own bKash/Nagad at checkout, sales pages, reviews | `modules/growth`, `jobs/growth.jobs.ts` | `/unfinished`, `/campaigns`, Online store → Sales pages, Reviews, Marketing |
| Plans Tong, Haat, Gonj, Bondor, Sodagor | `db/platform-defaults.ts`, migration `new_plans` | landing page, sign-up, billing |

## Open

- [ ] A real WhatsApp Business account, Facebook pixel with token, TikTok pixel, and SMS account. So far only stand-in servers answered. TikTok's browser snippet was written from memory: compare it with TikTok's own.
- [ ] Courier history: no built-in courier has an address for it yet. Set it in Super Admin → Couriers when a courier gives one.
- [ ] Android app in the Play Store: `docs/android-app.md`, after the domain is live.
- [ ] VAT on DevEngine's own subscriptions (15% is set): ask the VAT professional whether 5% applies.

## Not built, on purpose or for later

- Putting a piece that the supplier repaired or replaced back into stock; billing a repair again after its bill was voided.
- Pairing a phone or tablet as the customer screen (it works on a second monitor of the same computer).
- Restaurant, jewellery, tailoring, manufacturing, a field-sales app, full double-entry books, LAN printers from a browser.

## Verified

- 1,577 backend and 467 web and core tests, typechecks, RLS check, production builds.
- Chrome at 390, 820 and 1280 px on a throwaway database: 45 screens, the till up to the payment window, the landing page and a shop's website. No crash and no sideways scrolling.
- The upgrade was rehearsed on a copy of the dev database first: the shop, its user and product stayed as they were.
