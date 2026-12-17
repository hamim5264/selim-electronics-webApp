# DevEngine POS

**One system for a shop in Bangladesh to sell at the counter, sell online and keep its accounts.** It is owned by DevEngine, and many shops use it side by side. Each shop sees only its own data.

A shop owner registers, DevEngine approves the shop, and the owner gets a POS, stock and accounts, and a website for the shop. Shops pay by monthly or yearly plan, and there is a free plan. Everything works in English and Bangla.

## Progress

<p align="center">
  <img src="docs/images/progress.svg" alt="Total progress 74%: 20 of 27 steps. Web app 7 of 7, server and database 12 of 12, going live 1 of 8." width="720">
</p>

**The software is built and works on our own computer. It is not on the internet yet.** Going live waits for a domain, a server (VPS), and SMS and payment accounts.

Every step counts the same, so 74% is the share of steps finished, not of time or cost. *Last updated: 17 December 2026.*

### Web app: 7 of 7

| | Step | What it covers |
|---|---|---|
| ✅ | A. Foundation | Works on phone, tablet and computer; English and Bangla; features open by plan |
| ✅ | B. Super Admin | Plans, shops, billing, support, audit log |
| ✅ | C. POS and products | Counter, sales, products, stock, purchases |
| ✅ | D. Money and customers | Khata, suppliers, offers, expenses, reports, VAT |
| ✅ | E. Orders and delivery | Online orders, couriers, cash on delivery |
| ✅ | F. Shop websites | Designs, checkout, order tracking |
| ✅ | G. Settings and staff | Roles, attendance, salary, printers, SMS |

### Server and database: 12 of 12

✅ means built and tested on our computer. ◐ means also built and tested here, but it still needs a check with a real account or a professional. Those checks are part of "Going live".

| | Step | Still to check for real |
|---|---|---|
| ✅ | H0. Foundation | |
| ✅ | H1. Accounts and Super Admin | |
| ✅ | H2. Products and stock | |
| ✅ | H3. Sales and POS, also without internet | |
| ✅ | H4. Money and customers | |
| ◐ | H5. Orders and delivery | Real courier accounts |
| ◐ | H6. Shop websites | Online payment, test server |
| ◐ | H7. Settings, staff and salary | Real SMS |
| ◐ | H8. Plans and billing | Online payment, test server |
| ◐ | H9. Reports and VAT | A VAT professional's review |
| ◐ | H9b. Extra market features | WhatsApp, Facebook, TikTok and SMS accounts |
| ✅ | H9c. Website designs by kind of business | |

### Going live: 1 of 8

| | Step | Who |
|---|---|---|
| ✅ | 1. Save the work to GitHub | Owner |
| ⬜ | 2. Buy the domain and server, open the accounts | Owner |
| ⬜ | 3. Lawyer and VAT professional | Owner |
| ⬜ | 4. Write the last code for the live server | Developer |
| ⬜ | 5. Try everything on a test server | Developer |
| ⬜ | 6. Put it on the real server | Developer |
| ⬜ | 7. Trial with 5 to 10 shops | Owner |
| ⬜ | 8. Open to everybody | Owner |

The full checklist is in [remaining-development.md](remaining-development.md).

## What is inside

| Part | Who uses it | What it does |
|---|---|---|
| **Landing page** | New customers | Shows the product and prices, and registers new shops |
| **Shop admin and POS** | Owner and staff | Runs the shop, at the counter and behind it |
| **Shop website** | The shop's customers | Browse, order, pay on delivery, follow the order |
| **Super Admin** | DevEngine | Approves shops, sets plans and features, bills, supports, watches for problems, manages the database |

### What a shop can do

- **Sell:** barcode or camera scan, split payment, hold a sale, returns and exchanges, quotations, kisti, selling without internet
- **Stock:** sizes and colours, IMEI, batches and expiry, branches, transfers, counts, labels
- **Buy:** suppliers, purchase orders, receiving goods, what is owed
- **Customers:** khata with reminders, groups and prices, offers, coupons, gift cards, loyalty points
- **Online:** own website with ready designs, orders, couriers, cash on delivery matching
- **Staff:** roles, attendance, leave, salary, activity log
- **Money:** cash drawer, bank and bKash accounts, expenses, loans, profit, 37 reports, VAT (Mushak) forms

What a shop gets depends on its plan. Super Admin can change plans, prices and features, also for one shop.

## Run it on your computer

Only the demo, with sample data and no server:

```bash
npm install
npm run dev              # http://localhost:8443
```

The real system needs Docker open and Node 26. First time on a new computer: see [developer.md](developer.md), section 3. After that, use one terminal for each:

```bash
npm run db:up && npm run dev:api   # database and server
npm run dev:connected              # landing page, shop admin, Super Admin
npm run dev:store                  # shops' websites
```

| Open | Address |
|---|---|
| Landing page | http://localhost:8444 |
| Super Admin | http://localhost:8444/workspace |
| Shop sign-in | http://localhost:8444/SHOP-NAME/login |
| Shop website (after publishing it) | http://localhost:3001/SHOP-NAME |
| Is the server working? | http://localhost:3000/api/v1/health |

Passwords, backups, tests and common problems are in [developer.md](developer.md).

### Online demo

https://hamim5264.github.io/selim-electronics-webApp/ shows the web app **with sample data only**. It works while the repository is public. Nothing there is saved to a server, so any email and password work. For example, add `/selim-electronics/admin/pos` to see the counter of a sample shop. The manager PIN is `1234`.

## How it is built

```text
Shop admin, POS, Super Admin (React + Vite) ──┐
Shop websites (Next.js) ──────────────────────┼──> API (NestJS) ──> PostgreSQL  all data
Phone apps (Flutter, later) ──────────────────┘         │
                                                        └──> Redis       background jobs, limits
```

| Folder | What it holds |
|---|---|
| `src/` | Web app: landing page, shop admin, POS, Super Admin |
| `storefront/` | Shops' websites |
| `backend/` | Server, database tables and tests |
| `packages/` | Rules and parts shared by the web app, websites and server |
| `infra/` | Docker set-up |
| `docs/` | Design documents, one for each step |

**Rules that never change**

- The database itself keeps shops apart, not only the code.
- Only the server decides prices, rights, plans and payments. A browser is never trusted.
- Records of stock and money are only added to, never edited. A mistake is corrected with a new entry.
- A sale and its stock change are saved together or not at all.
- Passwords, keys and customer data never go to GitHub.

## Documents

| Read | For |
|---|---|
| [developer.md](developer.md) | Everyday commands |
| [remaining-development.md](remaining-development.md) | What is left before going live |
| [backend/README.md](backend/README.md) | Working on the server |
| [backend/MEMORY.md](backend/MEMORY.md) | Where the work stands, and why things were decided |
| [docs/README.md](docs/README.md) | Design of each step |
| [docs/vat-review](docs/vat-review/README.md) | VAT samples for a professional to check |

**To update the progress circles:** change the numbers in [docs/images/progress.svg](docs/images/progress.svg) and the tables above.
