# What is left before going live

Last updated: 17 December 2026. Tick a box when it is done: change `[ ]` to `[x]`.

## Where the project stands

**The software is built and works on our own computer:** the landing page, Super Admin, shop admin and POS, shops' websites, orders, delivery, staff, billing, reports and VAT. All automatic tests pass (1,594 for the server, 472 for the web app).

**It is not on the internet yet.** What is left is mostly accounts, servers and checks, and only a little new code. No real SMS, courier booking or online payment has ever gone through: they were tested against stand-ins.

| Part | State |
|---|---|
| Features for shops, customers and Super Admin | ✅ Built, tested locally |
| Saved to GitHub | ✅ 17 December, branches `main`, `backend-frontend` and `backend-only` |
| Accounts with other companies (SMS, payment, couriers …) | ❌ None yet |
| Server, domain, backups | ❌ None yet |
| Code for the live server | ◐ A few pieces left (step 4) |
| Legal texts and VAT check | ❌ Open |
| Trial with real shops | ❌ After the above |

## The order to do it in

1. Save the work to GitHub
2. Buy the domain and server, and open the accounts
3. Lawyer and VAT professional (can run beside the rest)
4. Write the last code for the live server
5. Put it on a test server and try everything for real
6. Put it on the real server
7. Trial with 5 to 10 shops
8. Open to everybody

**Waiting for the owner:** steps 2, 3 and 7. **For the developer:** steps 4, 5 and 6. Those can't be finished before step 2.

---

## 1. Save the work first ✅

Saved on 17 December. Push again after every piece of new work: what is not pushed exists **only on one Mac**.

- [x] Commit and push the branch `backend-frontend` to GitHub
- [x] Check that the automatic checks on GitHub are green
- [ ] Make a backup of the local database, if its data matters (commands in [developer.md](developer.md), section 8)

## 2. What the owner must get

Start with the first three rows: SMS, payment and Google Play check who you are, and that can take time.

| | What | Where | Why | Needed for |
|---|---|---|---|---|
| [ ] | Trade licence, TIN, BIN, business bank account | Government, bank | The companies below ask for business papers | Payment, SMS |
| [ ] | SMS account, with an approved sender name | SSL Wireless or Alpha SMS | Sign-up and sign-in codes. **Nobody can register without it** | **Launch** |
| [ ] | SSLCommerz store for DevEngine | SSLCommerz | Shops pay their plan online. Until then they pay by hand with bKash, Nagad or bank | Online plan payments |
| [ ] | Domain name | Any registrar, managed in Cloudflare | The address of everything | **Launch** |
| [ ] | Server for testing (2 vCPU, 8 GB) | Hostinger VPS | Try everything before customers see it | **Launch** |
| [ ] | Server for real use (4 vCPU, 16 GB, NVMe) | Hostinger VPS, the data centre closest to Bangladesh | Runs the live system | **Launch** |
| [ ] | Cloudflare account with R2 and Turnstile | Cloudflare | Protection, photo storage, backups, and stopping robots at checkout | **Launch** |
| [ ] | Email sending account | Resend, with the domain verified | Invitations, password codes, notices | **Launch** |
| [ ] | Sentry account | sentry.io | Reports errors on the live system | **Launch** |
| [ ] | Uptime checker | Any service that can call or message you | Tells you when the site is down | **Launch** |
| [ ] | Courier test accounts, at least two | For example Steadfast and Pathao | Check real parcel booking | Delivery |
| [ ] | Firebase project | Google | Push messages in a phone app | Later |
| [ ] | WhatsApp Business, Facebook pixel, TikTok pixel | Meta, TikTok | Check the marketing tools with real accounts | Later |
| [ ] | Google Play developer account | Google | Android app in the Play Store | Later |

Put passwords and keys in a password manager. Never in this file, in chats or on GitHub.

Each shop uses its **own** courier and payment accounts. The ones above are for DevEngine itself and for testing.

## 3. Law and tax

- [ ] **Lawyer:** terms of service (with the part about sharing COD risk counts between shops), privacy policy and refund policy. The pages on the website now are only placeholders, and there is no refund page yet.
- [ ] **VAT professional:** check our Mushak forms and registers. Samples and questions are ready in [docs/vat-review](docs/vat-review/README.md).
- [ ] **VAT on our own plans:** 15% is set. Ask whether 5% applies, then change it in Super Admin → Settings → Tax.

## 4. Code still to write

Only what the live server needs:

- [ ] Keep photos and files in Cloudflare R2 (now a folder on the Mac)
- [ ] Docker and Caddy set-up for the live server, with HTTPS and shops' own domains
- [ ] Make the server's Docker image smaller, and one for shops' websites
- [ ] Automatic deploy from GitHub: test server by itself, real server only after approval, and a way back to the last version
- [ ] Nightly backups to another place, and a tested way to restore them
- [ ] Alerts: disk full, memory, stuck jobs, failed payments, old backup
- [ ] Automatic browser tests of the six main journeys (sign-up to first sale, offline sale, online order to payout, credit and reminder, salary, plan limits)
- [ ] Speed test: 50 sales a second, answered in under 0.3 seconds
- [ ] The final legal texts on the website, with a refund page
- [ ] Short guides for emergencies: payment, courier or SMS down, disk full, server lost, security incident
- [ ] Import of exports from Hishabee and TallyKhata (a general CSV import exists)

The full technical list is in [backend/docs/phases/H10-hardening-launch.md](backend/docs/phases/H10-hardening-launch.md).

## 5. Try it for real on the test server

**Accounts**

- [ ] A real SMS and email arrive
- [ ] Book, track and cancel a parcel with two couriers
- [ ] Pay an order and a plan through the SSLCommerz test store
- [ ] A shop's own domain opens with HTTPS
- [ ] The whole life of a plan: trial, reminder, payment, late, locked, open again

**Devices**

- [ ] Receipt printer, cash drawer, barcode scanner and label printer
- [ ] An Android POS machine
- [ ] The camera scanner and a shop's website on a cheap Android phone with mobile internet
- [ ] Two counters selling without internet at the same time

**Safety**

- [ ] The security list in H10 is ticked
- [ ] Somebody from outside checks sign-in, separation of shops, payments and uploads
- [ ] Restore a backup on an empty server, and measure the time (target: under 2 hours)

**Language**

- [ ] Somebody who reads Bangla well goes through the shop admin and a shop's website

## 6. Go live

- [ ] Set up the real server like the test server, with **new** passwords and keys
- [ ] Save `APP_ENCRYPTION_KEY` and `PHONE_HASH_PEPPER` in the password manager. They can't be replaced if lost
- [ ] Create the first Super Admin account, with two-step sign-in
- [ ] In Super Admin, fill in: name, logo, contact details, plans and prices, **Getting paid**, tax details
- [ ] In Super Admin → Website content, fill in: texts, customer apps, adverts, real reviews
- [ ] Switch on only the couriers that were tested
- [ ] Backups run, and every alert reached your phone once
- [ ] Register a test shop from a phone and do everything once: product, sale, website, order

Test shops on the Mac stay there. The live system starts with an empty database.

## 7. Trial, then open

- [ ] 5 to 10 friendly shops, Selim Electronics first, free for 3 months
- [ ] Talk with them every week, and repair what they find
- [ ] Decide who answers support, and when
- [ ] Open to everybody: free plan and paid plans, with a coupon for people who bring a shop

## After launch

Not needed to start:

- [ ] Android app in the Play Store ([docs/android-app.md](docs/android-app.md))
- [ ] Flutter POS app, and a customer app if shops ask for one
- [ ] Printers on the network and live weighing scales (a browser can't reach them without a helper program)
- [ ] Courier history of a customer, when a courier offers it

## The shortest way to the first real shop

Online payment, courier accounts and the marketing accounts can come later. The trial can start with:

1. Work saved to GitHub
2. Domain, Cloudflare and one server
3. A working SMS account, and email
4. The live server code from step 4, with backups that were restored once
5. Terms and privacy texts
6. Shops paying by hand, and customers paying cash on delivery
