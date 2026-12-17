# Developer commands

Everyday commands for running DevEngine POS on your own computer. Run them from the **project root** (the folder with this file) unless it says otherwise.

## 1. Quick start (every day)

**Step 1. Open Docker.** Press `Cmd + Space`, type `Docker`, press Enter. Or in a terminal:

```bash
open -a Docker
```

Wait until the whale icon in the menu bar stops moving.

**Step 2. Open three terminals in the project folder** and leave them all open:

| Terminal | Type this | What it runs |
|---|---|---|
| 1 | `npm run db:up` and then `npm run dev:api` | Database and server (port 3000) |
| 2 | `npm run dev:connected` | Landing page, Super Admin, shop admin (port 8444) |
| 3 | `npm run dev:store` | Shops' websites (port 3001) |

**Step 3. Open** http://localhost:8444 (Super Admin: http://localhost:8444/workspace).

Terminal 3 is only needed to look at shops' websites. Without it, Chrome says "This site can't be reached" on port 3001.

Only need the demo with sample data? `npm run dev` is enough: no Docker, no server.

**To stop:** press `Ctrl + C` in each terminal. Then you may quit Docker.

### Should Docker stay open?

**Yes, while you work.** The database (PostgreSQL) and Redis run inside Docker. If you quit it, sign-in stops and no data loads.

| When | What to do with Docker |
|---|---|
| You are working on the project, or running the server's tests | Keep it open |
| You are finished for the day | You can quit it: whale icon → Quit Docker Desktop. It frees memory |
| You only use the demo (`npm run dev`) | Not needed |
| You restarted the Mac, or quit Docker | Open it again, then run `npm run db:up` again |

**Your data is safe** when you quit Docker, restart the Mac or run `npm run db:down`. It is only lost with `npm run db:reset`, or if you delete the volumes or use "Clean / Purge data" inside Docker Desktop.

**Open Docker by itself when the Mac starts:** Docker Desktop → Settings → General → "Start Docker Desktop when you sign in to your computer". You still run `npm run db:up`.

**Is it running?** Both lines should say `healthy`:

```bash
docker ps
```

Later, on the live server, all of this runs by itself day and night. You won't open Docker or terminals for your customers.

## 2. The addresses

| Address | What it is | Started with |
|---|---|---|
| http://localhost:8443 | **Demo** web app: sample data in the browser, no server, no real accounts | `npm run dev` |
| http://localhost:8444 | **Connected** web app: real accounts and data from your server | `npm run dev:connected` |
| http://localhost:8444/workspace | Super Admin sign-in | `npm run dev:connected` |
| http://localhost:8444/SHOP-NAME/login | Shop sign-in, for example `/my-shop/login` | `npm run dev:connected` |
| http://localhost:3001/SHOP-NAME | A shop's website, for example `/my-shop` (publish it first: Online store → Publish) | `npm run dev:store` |
| http://localhost:3000/api/v1/health | Is the server working? | `npm run dev:api` |
| http://localhost:3000/api/v1/docs | The API description (JSON) | `npm run dev:api` |

Connected today: Super Admin, shops' websites and the whole shop admin, with finance, reports and VAT.

Selling without internet survives a page reload only in the built app (`npm run build`), not on 8444: there, don't reload while offline.

To change settings of the shops' websites, copy `storefront/.env.example` to `storefront/.env.local`. They work without it.

If real sign-in says "No DevEngine staff account with that email", check the address: you are probably on 8443 (demo) and need 8444.

## 3. First time on a new computer

You need Docker Desktop and Node 26 (`mise install` installs the right Node).

```bash
npm install
cp backend/.env.example backend/.env     # skip if backend/.env already exists
npm run db:up
npm run db:deploy -w @devengine/backend  # creates the tables
npm run db:seed                          # adds the plans and add-ons
npm run admin:create -- --email you@example.com --name "Your Name"
```

## 4. Accounts and forgotten passwords

Passwords can't be looked up, only replaced.

**Super Admin: a teammate forgot the password or has a new phone.** Open Team in Super Admin and press **New password** (you get a link to send them) or **Reset 2FA**. Your own password and phone: avatar, top right → **My account**.

**Super Admin: you forgot your own password and nobody else is an owner.** This sets a new one (at least 12 characters, asked for in the terminal):

```bash
npm run admin:create -- --email you@example.com --name "Your Name"
```

The same command creates the account if the email is new. It also sets the role to `owner`. For another role add `--role finance`, `support`, `reviewer` or `viewer`.

**Super Admin: lost the authenticator app.** Add `--reset-2fa`. You set a new password and scan a new QR code at the next sign-in:

```bash
npm run admin:create -- --email you@example.com --name "Your Name" --reset-2fa
```

**Super Admin: locked out by the allowed IP list.** Add `--clear-ip-allowlist` to the same command.

**Forgot which email you used?**

```bash
docker exec devengine-dev-postgres-1 psql -U postgres -d devengine -c "select email, name, role, status from platform_users"
```

**Shop owner or staff: forgot the password.** Open the shop's sign-in page on port 8444 and press **Forgot password?**. No SMS is sent on your computer: the code is shown on the screen.

**Shop staff: forgot the PIN.** The owner opens Staff → the person → **Reset PIN**. They then choose a new one in their menu, top right: **Set my PIN**.

**Add a staff member.** Staff → **Invite**. No SMS is sent on your computer: copy the link from the window and open it in another browser (or a private window). The code is shown on the screen.

**See the shops and their owners' phone numbers:**

```bash
docker exec devengine-dev-postgres-1 psql -U postgres -d devengine -c "select t.slug, u.name, u.phone from tenant_members m join tenants t on t.id = m.tenant_id join users u on u.id = m.user_id where m.is_owner"
```

## 5. Add a courier (no code)

Any courier with a JSON or form API can be added while DevEngine is live, in Super Admin → **Couriers** (http://localhost:8444/workspace/couriers). You need the courier's API document.

1. **Add a courier**, or **Start a new one from this** on a similar one. Type its name and API address.
2. **Shop's keys:** what each shop copies from the courier's panel, for example an API key.
3. **Requests:** the address and body for booking a parcel, and where the consignment number is in the answer. The rest (sign-in, areas, stores, status, cancel) is optional.
4. **Status words:** the courier's own words, such as `Delivered`, and what each one means.
5. **Webhook:** only if the courier reports by itself.
6. **Try it:** type test keys, look at each request, send it. Keys typed here are not stored.
7. **Save and switch on.** Shops then find it under Delivery → Couriers and type in their own keys.

If a courier later changes something, edit it the same way. **History** brings back an earlier version. New status words nobody knew show up on the courier's card: give each a meaning.

A courier with an XML/SOAP API, or one that wants every request specially signed, can't be added this way. Shops can still send with it: switch "It has an API" off and they type in the tracking number.

Couriers can't send live updates to your own computer. That works once DevEngine is online; until then use **Ask now** on the order.

## 6. Billing: what shops pay DevEngine

**Let shops pay by hand.** Super Admin → Settings → **Getting paid** → add your bKash, Nagad, Rocket or bank account. The shop sends the money and types in the transaction number. You confirm it in **Billing → To check**.

**Let shops pay online.** You need DevEngine's own SSLCommerz store. Put its ID and password in `backend/.env` and restart the server:

```bash
BILLING_SSLCOMMERZ_STORE_ID=
BILLING_SSLCOMMERZ_PASSWORD=
BILLING_SSLCOMMERZ_SANDBOX=true     # only with a test store
```

**See what happens when time goes by.** This moves one shop of your local database some days ahead:

```bash
npm run billing:skip -- --shop SHOP-NAME --days 8
```

Then press **Run billing jobs** on the Super Admin overview. Reminders and locks only happen between 10 am and 8 pm. The command can't be undone and refuses any database that isn't on your computer.

## 7. Export the API as a JSON file

The server must be running (`npm run dev:api`). This saves the file to your Desktop:

```bash
curl -s http://localhost:3000/api/v1/docs -o ~/Desktop/devengine-api.json
```

It is a standard OpenAPI 3.1 file. Import it into Postman or Insomnia to try the API, or use it to generate code for the Flutter app. Export it again after the API changes.

In Postman, set the base URL to `http://localhost:3000`. Most routes need a sign-in token: call `POST /api/v1/auth/login` first and send the `accessToken` from the answer as a Bearer token.

## 8. Database

| Command | What it does |
|---|---|
| `npm run db:studio` | Opens the database in the browser, to look at and edit rows |
| `npm run db:deploy -w @devengine/backend` | Applies new database changes (after pulling new code) |
| `npm run db:migrate` | For developers: creates a new database change from `schema.prisma` |
| `npm run db:seed` | Adds missing plans and add-ons. Safe to run again |
| `npm run db:check-rls` | Checks that one shop can never see another shop's data |
| `npm run db:reset` | **Deletes all data** and rebuilds empty tables. Afterwards run `npm run db:seed` and create your Super Admin again |

**Open a database terminal** (type `\q` to leave):

```bash
docker exec -it devengine-dev-postgres-1 psql -U postgres -d devengine
```

**Back up the database** to your Desktop:

```bash
docker exec devengine-dev-postgres-1 pg_dump -U postgres -d devengine -Fc > ~/Desktop/devengine-backup.dump
```

**Restore that backup.** This **replaces the data you have now**. Stop the server first:

```bash
docker exec -i devengine-dev-postgres-1 pg_restore -U postgres -d devengine --clean --if-exists < ~/Desktop/devengine-backup.dump
```

Product photos aren't in the database. They are in `backend/.data/files`, so copy that folder too.

Backups can hold real customer data. Never put one in the project folder or on GitHub.

## 9. Check the code before saving it to GitHub

```bash
npm run typecheck        # web app: finds type mistakes
npm test                 # web app tests
npm run typecheck:api    # server: finds type mistakes
npm run test:api         # server tests (Docker must be running; uses its own test database)
npm run typecheck:store  # shops' websites: finds type mistakes
npm run build:store      # builds shops' websites
npm run build            # builds the web app into dist/
```

## 10. Build and run the server without watch mode

```bash
npm run build -w @devengine/backend
cd backend
node --env-file=.env --enable-source-maps dist/main.js
```

Background jobs (photo sizes, CSV import) run inside the server on your computer. To run them on their own, set `JOBS_IN_API=false` in `backend/.env` and start `npm run dev:worker` in another terminal. The worker also runs the nightly jobs.

## 11. When something goes wrong

**To look at or correct data, use Super Admin → Database** (owner only). Open the rows with your password, choose the shop, then search, edit, add, delete or download. Money history and passwords can't be changed there. It is not a backup. **Map of all connections** on the same page shows how all tables are linked.

**First look in Super Admin → Settings → Problems.** Server errors, failed background jobs and crashed screens are listed there. Open one and press **Copy for the developer**. Settings → System shows whether the database, Redis and the background jobs are running.

| Problem | What to do |
|---|---|
| `docker: command not found` | `export PATH="$HOME/.docker/bin:$PATH"` |
| `Cannot connect to the Docker daemon` | Open Docker Desktop and wait until it is running |
| Wrong Node version | `export PATH="$(mise where node)/bin:$PATH"` |
| Connected app shows "can't reach the server" or data doesn't load | Check http://localhost:3000/api/v1/health. If it doesn't open, run `npm run dev:api` |
| Super Admin says "Can't reach the server" | Same: the server (`npm run dev:api`) or Docker isn't running. Open http://localhost:8444/workspace, not 8443 |
| Chrome says "This site can't be reached" on port 3001 | Shops' websites aren't running: `npm run dev:store` |
| A shop's website shows "not found" | The shop must publish it (Online store → Publish), and the address needs the shop's name: http://localhost:3001/SHOP-NAME |
| A change doesn't show on a shop's website | Wait a minute, or add `STOREFRONT_INTERNAL_URL=http://127.0.0.1:3001` to `backend/.env` and restart `npm run dev:api` |
| A shop sees no couriers | `npm run db:seed`, then restart `npm run dev:api` |
| Server says a table or column doesn't exist | `npm run db:deploy -w @devengine/backend` |
| "Please wait a minute before asking for another code" | One code a minute, five an hour for each phone number |
| "Port is already in use" | See what uses it, then stop that one: `lsof -nP -iTCP:3000 -sTCP:LISTEN`, then `kill PID` with the number from the PID column |

**See the database log:**

```bash
docker logs --tail 50 devengine-dev-postgres-1
```

## 11a. Logos, names and the counter's devices

- **Platform name, logos, tab icon:** Super Admin → Settings → Branding.
- **A shop's logo and tab icon:** the shop's admin → Settings → Business profile.
- **Your photo:** Super Admin → My account, or in a shop: the menu top right → My profile.
- **Printer, cash drawer, scanner:** the shop's admin → menu top right → POS devices. Do it once on each computer or handheld, in Chrome or Edge.
- A printer that doesn't answer on Windows usually belongs to its Windows driver: choose "Print window" there.

## 12. Send real SMS, email and push

On your computer nothing is sent. To switch it on, put the keys in `backend/.env` and restart `npm run dev:api`:

| What | Keys | From |
|---|---|---|
| SMS, SSL Wireless | `SMS_PROVIDER=sslwireless`, `SSLWIRELESS_TOKEN`, `SSLWIRELESS_SID` | Their ISMS Plus panel. They must allow your server's IP address |
| SMS, Alpha SMS | `SMS_PROVIDER=smsnetbd`, `SMSNETBD_KEY` | sms.net.bd |
| Email | `RESEND_API_KEY`, `MAIL_FROM` | resend.com, with your domain verified |
| Push to the phone app | `FCM_SERVICE_ACCOUNT` | Firebase console |

Work on a timer needs the worker (`npm run dev:worker`): hourly billing, low stock and overdue alerts, khata reminders, and SMS that waited for the quiet hours to end.

## 13. Keep secret

- `backend/.env` holds passwords and keys. It is ignored by Git: keep it that way.
- The values in `backend/.env.example` are for your own computer only. A real server needs new ones.
- On a real server, never lose `APP_ENCRYPTION_KEY` (without it every shop must type its courier keys again) and never change `PHONE_HASH_PEPPER`.
- Don't share passwords, authenticator QR codes or sign-in tokens in chats or screenshots.

What is left before going live: [remaining-development.md](remaining-development.md).

More detail: [backend/README.md](backend/README.md) (server handbook), [backend/MEMORY.md](backend/MEMORY.md) (where the work stands), [docs/README.md](docs/README.md) (design).
