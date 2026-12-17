# International POS products, Bangladesh VAT/legal rules, and hardware and running costs (as of 16 December 2026)

Reading notes:
- **Conversion rates.** USD 1 = BDT 124.74; INR 1 = BDT 1.3486 (midpoint of 1.3476 bid / 1.3496 ask). Both are from the Bangladesh Bank sheet dated 10 December 2026 — [Bangladesh Bank](https://www.bb.org.bd/econdata/exchange_rate/exchange_rate_10_12_2026.pdf). All BDT equivalents are our arithmetic, before VAT and before any bank mark-up.
- **Dates.** "Read 16 Dec 2026" means the live page was opened on that day; most vendor pages carry no date of their own.
- **Evidence labels.** [PRIMARY] = law text, regulator, or the vendor's own page. [SNIPPET] = seen only in a search result summary because the page blocked access or was not opened; treat as weaker.

## 1. International POS products: which can a Bangladeshi shop really use, and at what price?

### Takeaway
Loyverse (free core) and Odoo (about USD 7-9 per user a month) are the real low-price foreign benchmarks; Tally has a Bangladesh site with USD prices. Square's payments do not work here, Shopify Payments is not available here, and Lightspeed and Erply cost BDT 6,000-36,000 a month. No foreign product was found with native bKash/Nagad integration or with Mushak forms included by the vendor; on Odoo, Mushak comes from paid third-party add-ons.

### Cited Findings

**Price table**

| Product | Price on source | BDT equivalent | Free tier | Source and status |
|---|---|---|---|---|
| Loyverse POS | Core USD 0. Add-ons: unlimited sales history USD 5/store/month (50/yr); employee management USD 5/employee/month (50/yr); advanced inventory USD 25/store/month (250/yr) | 624; 624; 3,119 a month (6,237; 6,237; 31,185 a year) | Yes. Free analytics cover the last 31 days only. 14-day trial on add-ons | [PRIMARY] [Loyverse](https://loyverse.com/pricing), read 16 Dec 2026 |
| Odoo Standard (Bangladesh tier) | USD 7.25 promo / 8.95 list per user/month billed yearly; 9.10 billed monthly (promo) | 904 / 1,116; 1,135 | One app free, unlimited users | Third-party tracker, page updated 18 Oct 2026: [OEC.sh](https://oec.sh/odoo-pricing/bangladesh.md). Free app: [PRIMARY] [Odoo](https://www.odoo.com/pricing) |
| Odoo Custom (Bangladesh tier) | USD 13.40 promo / 16.40 list per user/month billed yearly; 16.90 monthly | 1,672 / 2,046; 2,108 | - | [OEC.sh](https://oec.sh/odoo-pricing/bangladesh.md) |
| Odoo "Light User" (v20) | USD 2.90/user/month, covers POS operators | 362 | - | [OEC.sh](https://oec.sh/odoo-pricing/bangladesh.md) |
| Zoho POS | Standard USD 20 (15 if yearly); Professional 40 (30); Premium 75 (60), per location/month | 2,495 (1,871); 4,990 (3,742); 9,356 (7,484) | Yes: 1 register, 1 user, 50 transactions | [PRIMARY] [Zoho POS US page](https://www.zoho.com/en-us/pos/pricing.html), read 16 Dec 2026. US price list; no Bangladesh list found |
| Zoho Inventory | USD 29 / 79 / 129 / 249 per org/month, billed yearly | 3,617 / 9,854 / 16,091 / 31,060 | Yes: 50 orders, 1 user | [PRIMARY] [Zoho Inventory](https://www.zoho.com/inventory/pricing/), read 16 Dec 2026 |
| TallyPrime (Bangladesh site) | Silver (single PC) USD 405; Gold (multi-user) USD 1,215 | 50,520; 151,559 | 7-day trial [SNIPPET] | [PRIMARY] [Tally Bangladesh](https://tallysolutions.com/bd/en/buy-tally/), read 16 Dec 2026. Includes 1 year of its software service |
| Shopify | Basic USD 25; Grow 65; Advanced 399/month. POS Pro add-on USD 89/location/month billed yearly | 3,119; 8,108; 49,771; 11,102 | No (3-day trial) | [PRIMARY] [Shopify Bangladesh POS page](https://www.shopify.com/bd/pos/pricing), read 16 Dec 2026 |
| Lightspeed Retail | Basic USD 89; Core 149; Plus 289/month (1 register included) | 11,102; 18,586; 36,050 | No | [PRIMARY] [Lightspeed](https://www.lightspeedhq.com/pos/retail/pricing/), read 16 Dec 2026 |
| Erply | USD 59 / 49 per store (entry); 199 / 179 per store (multichannel); page does not label which is monthly and which yearly | 7,360 / 6,112; 24,823 / 22,328 | No | [PRIMARY] [Erply](https://erply.com/pricing/), read 16 Dec 2026 |
| Vyapar (India) | INR 3,420/year (May 2026). Newer: desktop+mobile Silver INR 4,399, Gold INR 4,799 a year (Nov 2026) | 4,612; 5,932; 6,472 a year | Mobile free tier reported | [Petpooja comparison, May 2026](https://blog.petpooja.com/industry-business-guides/retail-billing-software-price-india/) (a competitor's blog); Nov 2026 figures [SNIPPET] [productgrowth.in](https://productgrowth.in/tools/compare/vyapar-vs-mybillbook/) |
| GoFrugal (India) | INR 8,999/year | 12,136 a year | - | [Petpooja comparison, May 2026](https://blog.petpooja.com/industry-business-guides/retail-billing-software-price-india/) |
| Marg ERP (India) | INR 4,800-6,900/year; another source gives INR 8,100 one-time | 6,473-9,305 a year | - | [Petpooja comparison](https://blog.petpooja.com/industry-business-guides/retail-billing-software-price-india/); conflicts with [SNIPPET] [itforsme.in](https://itforsme.in/pricing/marg-erp-india) |
| Busy (India) | INR 4,999 one-time plus renewal; another source says INR 5,900/year | 6,742 | - | [Petpooja comparison](https://blog.petpooja.com/industry-business-guides/retail-billing-software-price-india/); conflicts with [SNIPPET] [Patron Accounting](https://www.patronaccounting.com/tools/accounting-software-comparison) |
| Petpooja (India) | "Flat annual fee", no figure given | not stated | - | [Petpooja](https://blog.petpooja.com/industry-business-guides/retail-billing-software-price-india/) |

Indian prices exclude 18% GST — [Petpooja](https://blog.petpooja.com/industry-business-guides/retail-billing-software-price-india/).

**Local fit: payments, language, Mushak**
- Square: card payments work only in the US, Canada, Australia, Japan, UK, Ireland, France and Spain, so Bangladesh is out [SNIPPET] — [Square Help](https://square.com/help/us/en/article/4956)
- Shopify Payments: Bangladesh is not in the supported list; merchants there must use a third-party provider — [Shopify Help](https://help.shopify.com/en/manual/payments/shopify-payments/supported-countries). Shopify then adds a fee on third-party payments: from 2% (Basic), 1% (Grow), 0.6% (Advanced) — [Shopify Bangladesh](https://www.shopify.com/bd/pos/pricing). Shopify does serve a Bangla-language Bangladesh page — [Shopify Bangladesh](https://www.shopify.com/bd/pos/pricing)
- Loyverse: the App Store listing includes Bengali among app languages [SNIPPET] — [App Store](https://apple.co/2SeQlrX). Custom payment types can be named by the shop, so "bKash" can be a label; this is not an integration [SNIPPET] — [Loyverse Help](https://help.loyverse.com/help/configuring-payment-types-loyverse)
- Odoo: Mushak comes from third-party add-ons. One (Odoo 19) is USD 39 one-time (BDT 4,865), covering Mushak 6.3 and a 9.1 worksheet with Bangla translation [SNIPPET] — [Odoo Apps, Modvanta](https://apps.odoo.com/apps/modules/19.0/mdv_bd_mushak). Another is USD 118.01 (BDT 14,721), covering 6.3, 6.1/6.2 and 9.1 [SNIPPET] — [Odoo Apps, Pokutsoft](https://apps.odoo.com/apps/modules/19.0/l10n_bd_mushak_vat)
- Tally: Bangladesh site in Bangla and English; nothing about Mushak was found on it — [Tally Bangladesh](https://tallysolutions.com/bd/en/buy-tally/)

**Features at the benchmark products**
- Loyverse free: sales analytics (31 days), items, components and low-stock alerts. Paid: team performance, permissions, hours, purchase orders, stock transfers — [Loyverse](https://loyverse.com/pricing)
- Lightspeed, on all plans: purchase orders, in-store and online loyalty, advanced reports, mobile scanner app, API access, custom user roles. AI document import is included only on the top plan — [Lightspeed](https://www.lightspeedhq.com/pos/retail/pricing/)
- Zoho POS limits plans by registers, users, purchase orders, API calls and connected Shopify stores — [Zoho POS](https://www.zoho.com/en-us/pos/pricing.html)
- Odoo puts its external API, multi-company and AI agents in the dearer Custom plan — [Odoo](https://www.odoo.com/pricing)

**Newer features worldwide**

| Feature | Evidence |
|---|---|
| AI insights in plain language | Lightspeed launched AI assistants in its retail product in January 2026 — [Lightspeed, 22 Jan 2026](https://www.lightspeedhq.com/news/lightspeed-commerce-unveils-q3-product-innovations-designed-to-help-merchants-run-smarter-and-serve-better/). Square AI gives business and neighbourhood insights [SNIPPET] — [Square press](https://squareup.com/us/en/press/square-releases-ai) |
| AI adoption | Salesforce: 43% of retailers piloting AI [SNIPPET] — [Salesforce](https://www.salesforce.com/blog/?p=30192). Deloitte, 330 executives: 68% expect agentic AI in 12-24 months [SNIPPET] — [Deloitte](https://www.deloitte.com/au/en/Industries/consumer/perspectives/global-retail-industry-outlook.html). Vendor/consultant surveys of larger markets, not Bangladesh |
| Voice | Square launched AI voice ordering for restaurants in October 2025 [SNIPPET] — [TechCrunch](https://techcrunch.com/2025/10/08/square-launches-ai-voice-ordering-and-an-integrated-bitcoin-solution-for-merchants) |
| Self-checkout | Cited by 36% of small US retailers, down 7 points in a year [SNIPPET] — [Toast 2026 survey](https://pos.toasttab.com/th-us/blog/data/voice-of-the-retail-industry-survey-2026) |
| Embedded finance | Lightspeed Capital offered in select regions — [Lightspeed](https://www.lightspeedhq.com/pos/retail/pricing/) |
| Phone as card reader | Lightspeed Android contactless payments, general release January 2026 in 7 countries, not Bangladesh — [Lightspeed](https://www.lightspeedhq.com/news/lightspeed-commerce-unveils-q3-product-innovations-designed-to-help-merchants-run-smarter-and-serve-better/) |
| Supplier marketplace inside POS | Lightspeed Marketplace/NuORDER — [Lightspeed](https://www.lightspeedhq.com/news/lightspeed-commerce-unveils-q3-product-innovations-designed-to-help-merchants-run-smarter-and-serve-better/) |
| Staff performance, purchase orders, stock transfers | Already ordinary, sold as small add-ons — [Loyverse](https://loyverse.com/pricing) |

### Inferences
- Foreign tools set two anchors: zero for a one-till shop (Loyverse) and about BDT 900-1,100 per user a month for a full suite (Odoo). A local product is better defended on Bangla, bKash/Nagad, Mushak, SMS and local support than on price alone.
- Loyverse's split (free till, paid history/staff/advanced stock) is a proven map of what small shops are asked to pay extra for.
- AI question-and-answer on the shop's own data is now appearing at premium vendors. Self-checkout is not a priority for small shops.

### Gaps
- Loyverse: BDT currency support not confirmed. The help page says only to pick from a drop-down.
- Odoo's own page showed CAD prices to our reader (35.20 Standard, 57.90 Custom, yearly), so the Bangladesh USD price rests on a third-party tracker.
- The official Vyapar page rendered no prices. Official GoFrugal, Marg, Busy and Petpooja price pages were not found. No evidence was found that any of these sells a Bangladesh/Mushak version.
- Zoho Books for Bangladesh: no local edition, BDT price or Mushak support found.
- WhatsApp receipts, reorder suggestions and app marketplaces: no usable adoption statistic found.

## 2. VAT, fiscal-device and data rules in force in FY2026-27

### Takeaway
Core thresholds did not change: turnover tax listing from BDT 30 lakh, VAT registration above BDT 50 lakh, and NBR-prescribed software compulsory above BDT 5 crore. Two things changed late and many guides are wrong about them: the "all retailers must register" plan was dropped in June 2026, and VAT returns went quarterly in July but back to monthly from 1 October 2026.

### Cited Findings

**Thresholds and rates**

| Item | Rule now | Source |
|---|---|---|
| Below BDT 30 lakh a year | No listing duty; "listing limit" is BDT 30 lakh | [PRIMARY] [VAT & SD Act 2012, s.2(48), current text](https://bdlaws.minlaw.gov.bd/act-print-1106.html) |
| BDT 30-50 lakh | Turnover tax listing. Still 4% of turnover until the government notifies fixed amounts by area and trade, which may not exceed BDT 2 lakh | [PRIMARY] [VAT Act s.63(1), effective 1 July 2026](https://bdlaws.minlaw.gov.bd/act-print-1106.html); agrees: [PwC, reviewed 16 Dec 2026](https://taxsummaries.pwc.com/bangladesh/corporate/other-taxes) |
| Above BDT 50 lakh | VAT registration (cut from BDT 3 crore, effective 9 January 2025) | [PRIMARY] [VAT Act s.2(57) and note 28](https://bdlaws.minlaw.gov.bd/act-print-1106.html) |
| Registration whatever the turnover | Importers/exporters, tender or contract suppliers, supplementary-duty goods, and 175 listed goods and services | [KPMG member firm, Bangladesh Tax 2026-27](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf) |
| Standard rate | 15% | [KPMG firm](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf) |
| Traders (shops) | 7.5% generally; medicine 2.4%; petroleum 2%; some wholesale such as clothing and paper 1.5%. A trader may choose 15% and claim input credit | [KPMG firm](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf) |

- Conflict resolved: the Finance Bill (11 June 2026) proposed deleting the BDT 30 lakh floor so every trader would be listed — [KPMG firm on the Bill](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Salient_features_of_Finance_Bill_2026(Tax-and_VAT).pdf). The government decided to withdraw it after retailer protests — [Financial Express, 28 June 2026](https://thefinancialexpress.com.bd/economy/govt-to-drop-package-vat-plan-for-minnows). The current law text still has BDT 30 lakh, so the floor survived.
- The KPMG guide states the fixed turnover tax cap as "Taka 2 million"; the Act says BDT 2 lakh. Use the Act.
- A shopkeepers' association leader quotes BDT 35 lakh as the exempt limit — [Dhaka Tribune, 14 Nov 2026](https://www.dhakatribune.com/business/424608/nbr-reaches-out-to-retailers-to-cover-revenue). The law says 30.

**BIN (VAT number) is now needed for ordinary business**
- From 1 July 2026 a BIN **or proof of turnover-tax listing** must be shown to open or run a current/STD bank account, take a business loan, renew a trade licence, **open an MFS (bKash/Nagad) merchant account**, join a trade body, get electricity/gas in the business name, or register a vehicle — [PRIMARY] [VAT Act s.4(3)](https://bdlaws.minlaw.gov.bd/act-print-1106.html)
- Many small owners are registering only because of the bank-account rule — [Dhaka Tribune, 14 Nov 2026](https://www.dhakatribune.com/business/424608/nbr-reaches-out-to-retailers-to-cover-revenue)

**Returns: monthly again**
- The Finance Act 2026 moved returns to quarterly from July. An ordinance of 14 October 2026, then a Bill passed 17 November 2026, restored monthly filing with effect from 1 October 2026 — [UNB](https://unb.com.bd/category/Bangladesh/amendment-to-vat-law-restores-monthly-submission-of-returns/200600)
- The law now says: file for each tax period within 15 days of its end (20 days for government bodies, banks, insurers and nil returns). NBR may make e-filing compulsory by order — [PRIMARY] [VAT Act s.64, replaced by Act 113 of 2026](https://bdlaws.minlaw.gov.bd/act-print-1106.html)
- One analysis says turnover-tax payers now also file monthly, because the "tax period" definition was not repaired — [Financial Express, 5 Dec 2026](https://thefinancialexpress.com.bd/views/changes-in-vat-return-filing)
- Warning: the KPMG 2026-27 guide and other mid-2026 guides still say quarterly; they predate the reversal.

**Mushak forms**

| Form | Use |
|---|---|
| 6.1 | Purchase register |
| 6.2 | Sales register |
| 6.2.1 | Combined purchase and sales register |
| 6.3 | VAT invoice, two copies for every supply |
| 6.6 | Certificate of VAT withheld |
| 9.1 | VAT return; the Bill note says registered traders get a split form, 9.1.1 |
| 9.2 | Turnover tax return |

- Sources for the table: [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf); 9.1.1 and 9.2 from [KPMG firm on the Bill](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Salient_features_of_Finance_Bill_2026(Tax-and_VAT).pdf)
- A shop's own invoice design can count as a VAT invoice if it carries all Mushak 6.3 information. Mushak 6.3 may be issued from ERP software and kept electronically — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)

**Must POS/ERP software be NBR-enlisted?**
- VAT-registered businesses with turnover **above BDT 5 crore (50 million) in the previous year** must keep VAT records in NBR-prescribed software: either from an NBR-approved vendor, or their own software meeting NBR's technical specification — [KPMG firm guide 2026-27](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)
- Registered entities may keep 6.1, 6.2, 6.2.1 and 6.3 in their ERP without prior approval — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)
- Since 1 July 2026, records in ERP or NBR-prescribed VAT software, kept securely on a server, are legally accepted evidence and may be presented electronically — [PRIMARY] [VAT Act s.107(2A)](https://bdlaws.minlaw.gov.bd/act-print-1106.html)
- **Vendor liability:** if an NBR-approved vendor's software is used to tamper with, change or share/report data to evade VAT, both the vendor and the user face a penalty of 1 to 2 times the VAT evaded — [PRIMARY] [VAT Act, penalty table item (থ)](https://bdlaws.minlaw.gov.bd/act-print-1106.html)

**EFD/SDC status**
- The vendor (Genex) was to install 60,000 devices in year one and 300,000 in five more years; about 11,000 were in place by August 2024, NBR issued a show-cause letter and considered dropping the retail plan — [Financial Express, 22 Aug 2024](https://thefinancialexpress.com.bd/economy/retail-vat-collection-flops-on-efd-setback)
- A 2026 country booklet gives 11,000-18,000 installed against the 300,000 plan, and says it "materially underdelivered" [SNIPPET] — [VATupdate, 28 Aug 2026](https://www.vatupdate.com/2026/08/28/bangladesh-e-invoicing-e-reporting-country-booklet/)
- In early 2025 NBR ordered EFD/SDC in all highway hotels and restaurants [SNIPPET] — [UNB](https://unb.com.bd/category/Business/electronic-vat-machines-made-mandatory-at-highway-restaurants-to-halt-cheating-nbr/154567)
- Buyers need not withhold VAT on goods invoiced through EFD/SDC showing the buyer's name and VAT number — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)

**E-invoicing, e-VAT link, and a government app**
- E-invoicing: NBR sought a software firm in October 2024, starting with large taxpayers — [Financial Express, 31 Oct 2024](https://thefinancialexpress.com.bd/economy/e-invoice-nbrs-latest-trial-on-vat-system). As of August 2026 no compulsory date was in law [SNIPPET] — [VATupdate](https://www.vatupdate.com/2026/08/28/bangladesh-e-invoicing-e-reporting-country-booklet/)
- ERP-to-NBR filing of Mushak 9.1 exists as a pilot for manufacturers under the Large Taxpayer Unit and Dhaka (East) — [Digi Bangla, 1 July 2025](https://digibanglatech.news/155181)
- **NBR is building its own app, expected from January 2027.** It will keep sales records, issue receipts, generate e-invoices and offer payment. Distributors of large manufacturers come first, then all wholesalers in phases — [Dhaka Tribune, 14 Nov 2026](https://www.dhakatribune.com/business/424608/nbr-reaches-out-to-retailers-to-cover-revenue)
- Suppliers must collect 0.2% advance income tax from retailers — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf). NBR is now moving to enforce it — [Dhaka Tribune](https://www.dhakatribune.com/business/424608/nbr-reaches-out-to-retailers-to-cover-revenue)

**How long records must be kept**
- VAT: 5 years, longer while a dispute is open — [PRIMARY] [VAT Act s.107](https://bdlaws.minlaw.gov.bd/act-print-1106.html)
- Income tax: companies 12 years, others 6 years — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)

**Personal Data Protection Act 2026 (Act 63 of 2026, 10 April 2026)** — all points [PRIMARY] from the [law text](https://bdlaws.minlaw.gov.bd/act-print-1692.html)
- In force from 6 November 2025, except s.23 (Chief Data Officer) and s.31-35 (complaints, fines, compensation). Those start on a date the government notifies after 18 months from issue, so not before about October 2027.
- Consent must be free, specific, clear and withdrawable. The person must be told the purpose, how long data is kept, about transfers and how to withdraw (s.5).
- Keep a register of personal-data processing records for at least 5 years, unless another rule says otherwise, and keep it up to date (s.19); report harmful breaches to the authority (s.20); plan technical safeguards (s.22).
- Data may go abroad with consent, or where needed for a contract with the person (s.29(3)), but only to places with suitable protection as set by regulation (s.29(4)). Bulk cross-border transfer of national ID, passport, TIN or biometric data must be notified to the authority (s.29(6)).
- Fines once active: up to BDT 25 lakh for breaching people's rights or failing on security; up to BDT 50 lakh for a "significant" data holder for rights breaches (s.32-33). These apply to processors as well as data holders.

**Tax on the software business itself**
- Software/IT services income is exempt from income tax **only up to 30 June 2027**, for certain listed activities and with conditions — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf). Industry says the budget gave no sign of an extension — [Daily Star, 2 July 2026](https://www.thedailystar.net/business/economy/news/it-sector-experts-call-extended-tax-holiday-4213486)
- VAT on a subscription: software and its remote updates, and web hosting, are "electronic services" in the Act — [PRIMARY] [VAT Act s.2(18)](https://bdlaws.minlaw.gov.bd/act-print-1106.html). For the rate, PwC lists "information technology enabled service" at **5%** in its withholding table — [PwC, reviewed 16 Dec 2026](https://taxsummaries.pwc.com/bangladesh/corporate/other-taxes). NBR's online calculator shows 4.5% for code S099.10, undated and possibly old — [NBR calculator](https://nbr.gov.bd/e-services/vatcalculator/eng)
- Registered start-ups: local sales, imported services and office rent free of VAT from 1 July 2026 to 30 June 2035, if records are kept in ERP or NBR-nominated software — [KPMG firm on the Bill](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Salient_features_of_Finance_Bill_2026(Tax-and_VAT).pdf). The post-Act guide confirms no VAT withholding on supplies by registered start-ups — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)
- Start-up sandbox (income tax): Bangladeshi company, turnover up to BDT 100 crore, registered with NBR; no turnover tax and 9-year loss carry-forward — [KPMG firm guide](https://assets.kpmg.com/content/dam/kpmg/bd/pdf/Tax/Bangladesh_Tax_2026.pdf)

**Charging cards and bKash every month**
- bKash has a subscription product: the customer authorises automatic payments with start date, end date, fixed amount and cycle; failed payments trigger an SMS and retries agreed with the merchant [SNIPPET] — [bKash terms](https://www.bkash.com/page/subscription-payment-terms-conditions)
- bKash also has tokenised checkout: after linking once, later payments need only the PIN [SNIPPET] — [bKash](https://www.bkash.com/page/tokenized_checkout)
- Cards: one bank's terms require an SMS OTP for each online purchase [SNIPPET] — [HSBC Bangladesh](https://www.apps.asiapacific.hsbc.com/1/PA_ES_Content_Mgmt/content/bangladesh60/attachments/Terms_and_Conditions_for_eCommerce_Transaction.pdf)

### Inferences
- Legal must-haves for a shop POS: Mushak 6.3-complete invoice, 6.1/6.2/6.2.1 registers, monthly 9.1 figures, 7.5% trade VAT and 15% modes, a turnover meter warning at 30 lakh, 50 lakh and 5 crore, and at least 5 years of export (12 for companies).
- NBR enlistment is not needed to sell to most small shops. It becomes a sales requirement only for customers above BDT 5 crore, and it brings the vendor penalty with it.
- The BIN-for-merchant-account rule will pull small shops toward VAT paperwork even below the registration limit.
- A free NBR app from January 2027 is a competitive risk in wholesale/distribution first.
- Plan finances for income tax after 30 June 2027, and test whether start-up registration applies.

### Gaps
- VAT rate on a SaaS subscription is **not settled**: 5% is the likely ITES rate, but we could not open the FY2026-27 SRO defining S099.10 or confirm it covers SaaS. If it does not, the standard 15% applies. Needs a VAT consultant.
- No SRO setting the fixed turnover-tax amounts was found.
- Mushak 6.10 was not verified in any source opened. It is commonly described as the list of sales/purchases above BDT 2 lakh; confirm before building.
- No 2026 installed count of EFDs from NBR, no public e-VAT API document, and no current NBR list of enlisted software firms or enlistment fee was found. NBR's VAT pages carried injected gambling links on 16 Dec 2026, so treat that site with care.
- No Bangladesh Bank rule on merchant-started recurring card charges was found. The bKash pages blocked our reader, so fees and limits are unknown.
- PwC's Finance Act 2026 PDF blocked access.

## 3. Hardware retail prices in Bangladesh now

### Takeaway
At list price, a basic counter kit (58mm printer, wired scanner, small drawer) adds up to about BDT 9,400, and a normal 80mm kit to about BDT 15,900. Handheld Android POS units with printer start at about BDT 23,500, and barcode label scales cost about BDT 40,000-46,500.

### Cited Findings
All Star Tech prices are the current selling price read on 16 December 2026, in-stock items only.

| Item | Price range (BDT) | Examples | Source |
|---|---|---|---|
| 58mm receipt printer | 3,300-4,500 | Rongta RP582 3,300; Rongta RP58E-U 4,000; Xprinter XP-58IIL 4,200 | [Star Tech](https://www.startech.com.bd/pos-printer) |
| 80mm receipt printer | about 5,000-15,000 for common models; up to 22,000 | Xprinter Q807K 5,000; Rongta RP336-U 6,000; Rongta RP330-USE 8,700; Epson TM-T81III 13,800 | [Star Tech](https://www.startech.com.bd/pos-printer) |
| 1D wired scanner | 2,200-3,000 entry; branded 6,700-8,000 | Winson S011 2,200; Yumite YT-100 2,500; Honeywell 5145 6,700; Zebra LS2208 7,600 | [Star Tech](https://www.startech.com.bd/office-equipment/barcode-scanner) |
| 2D wired scanner | 2,700-3,600 entry; branded 9,500+ | Sunlux RH10S 2,700; Winson WNI-6750g 3,400; Zebra DS2208 9,500 | [Star Tech](https://www.startech.com.bd/office-equipment/barcode-scanner) |
| Wireless scanner | 3,150-8,000; premium 25,000+ | Sunlux XL-9010 3,150; Winson S682 4,600; Zebra DS2278 25,000 | [Star Tech](https://www.startech.com.bd/office-equipment/barcode-scanner) |
| Label printer | 6,800-15,800 desktop | Xprinter XP-365B-U (label and receipt) 6,800; Xprinter XP-420B 9,400; Zebra ZD230 15,800 | [Star Tech](https://www.startech.com.bd/label-printer) |
| Cash drawer | 3,900-8,600 | Rongta RT-335 mini 3,900; Rongta RT-410B2 6,500; Maken MK-425 7,800 | [Star Tech](https://www.startech.com.bd/cash-drawer) |
| Android handheld POS | 23,500-50,000 | Ciontek CS30 23,500; Sunmi V3 Family 40,000; V3 MIX 45,000; V2s Plus 50,000 | [Star Tech](https://www.startech.com.bd/pos-printer) |
| Android desktop POS | 92,000 | Sunmi D3 Pro, 15.6 inch | [Star Tech](https://www.startech.com.bd/pos-printer) |
| Barcode label scale, 30 kg | 45,000 | Rongta RLS1100A-LS and B-LS | [Star Tech](https://www.startech.com.bd/label-printer) |

- Same scale elsewhere [SNIPPET]: RLS1100 at BDT 45,000 — [Ryans](https://www.ryans.com/rongta-rls1100-waterproof-barcode-weighing-label-scale); RLS1100A-LS at 40,000, down from 46,500 — [TechLand](https://www.techlandbd.com/rongta-rls1100a-ls-weighing-label-scale)
- Conflict: BDStall listed a Sunmi V3 with printer at BDT 28,000 in July 2026 [SNIPPET] — [BDStall](https://www.bdstall.com/pos-machine/), against 40,000 at Star Tech; model and warranty may differ.
- Full bundles [SNIPPET]: "POS software and hardware complete package" BDT 65,000 — [BDStall](https://www.bdstall.com/pos-software/1/); "Super shop and mini shop full setup package" BDT 48,000, contents unclear — [BDStall](https://www.bdstall.com/bn/details/super-shop-mini-shop-pos-full-setup-package-172856/)

### Inferences
Sums of the list prices above, without a computer, paper or delivery:

| Kit | Parts | Sum (BDT) |
|---|---|---|
| Starter | RP582 58mm 3,300 + Winson S011 2,200 + RT-335 drawer 3,900 | 9,400 |
| Standard | RP336-U 80mm 6,000 + Winson 2D 3,400 + RT-410B2 drawer 6,500 | 15,900 |
| Standard + labels | Standard + XP-365B-U 6,800 | 22,700 |

- A phone or existing PC plus a starter kit keeps a shop's first spend under BDT 10,000, so software priced near that per year is a large share of the first outlay.

### Gaps
- Ryans, TechLand and BDStall block automated reading; no direct cross-check of printers and scanners. Daraz was not checked.
- POS all-in-one Windows PC prices were not found. Ryans lists counter packages with PC, but no price was visible.
- Star Tech prices are one shop's online list, not a market average.

## 4. Running costs for a SaaS in Bangladesh

### Takeaway
SMS is the main cost that grows with use, at about BDT 0.31-0.40 (number sender) or 0.55-0.64 (brand-name sender) each. WhatsApp utility messages now cost about the same or a little more than plain SMS. Hosting is small per shop, and gateway fees are about 2-2.5% but only from third-party sources.

### Cited Findings

**SMS**

| Recharge (BDT) | Non-masking per SMS | Masking per SMS | Validity |
|---|---|---|---|
| 1,500 | 0.40 | 0.64 | 6 months |
| 10,000 | 0.38 | 0.62 | 6 months |
| 22,000 | 0.35 | 0.60 | 1 year |
| 50,000 | 0.33 | 0.56 | 1 year |
| 90,000 | 0.31 | 0.55 | 1 year |

- Table: [PRIMARY] [Alpha SMS](https://sms.bd/Pricing), read 16 Dec 2026. Another provider advertises from BDT 0.24 [SNIPPET] — [Automas](https://sms.automas.com.bd/)
- BTRC set a floor of BDT 0.19 per SMS for operators selling to aggregators (2025 report) [SNIPPET] — [SAMENA](https://samenacouncil.org/samena_daily_news?news=83169)

**WhatsApp (official API), from 1 October 2026**
- Bangladesh became its own price market with lower utility rates [SNIPPET] — [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- Utility message (a receipt or due reminder): USD 0.0037 (BDT 0.46) [SNIPPET] — [Gupshup](https://partner-docs.gupshup.io/changelog/october-2026); USD 0.00426 (BDT 0.53), likely with reseller margin [SNIPPET] — [SleekFlow](https://help.sleekflow.io/en_US/pricing)
- Marketing message: USD 0.0732 (BDT 9.13) [SNIPPET] — [useinvent](https://www.useinvent.com/whatsapp-pricing/bangladesh); USD 0.08418 (BDT 10.50) [SNIPPET] — [SleekFlow](https://help.sleekflow.io/en_US/pricing)

**Collecting the subscription**

| Channel | Reported fee | Source (all third-party) |
|---|---|---|
| SSLCommerz cards | 2.5% (Amex 3.5%); one-time setup BDT 25,500 on the Basic plan | [SNIPPET] [TransFi](https://www.transfi.com/blog/sslcommerz-alternatives-for-cross-border-payments) |
| SSLCommerz mobile wallets | 1.85-2.1% | [SNIPPET] [PhotonPay](https://www.photonpay.com/hk/blog/article/payment-methods-in-Bangladesh) |
| bKash direct | 1.5-2% | [SNIPPET] [PhotonPay](https://www.photonpay.com/hk/blog/article/payment-methods-in-Bangladesh) |
| Nagad | about 1.15-1.25% | [SNIPPET] [PhotonPay](https://www.photonpay.com/hk/blog/article/payment-methods-in-Bangladesh) |
| Bangla QR | A 1% rate set in July 2026 is no longer a compulsory minimum | [Financial Express, 30 Sep 2026](https://thefinancialexpress.com.bd/trade/bb-rolls-out-new-measures-to-boost-bangla-qr-payments) |

- Bangla QR money must be credited to merchants at once from 1 October 2026 — [Financial Express](https://thefinancialexpress.com.bd/economy/bb-mandates-immediate-settlement-of-bangla-qr-payments-from-oct-1)
- On 26 July 2026 the High Court asked why MFS service charges should not be declared illegal, so fees could change [SNIPPET] — [bdnews24](https://bdnews24.com/bangladesh/8d4793491bcc)

**Hosting**

| Plan | Price per month | Source |
|---|---|---|
| DigitalOcean 2 vCPU / 4 GB | USD 24 (BDT 2,994) | [PRIMARY] [DigitalOcean](https://www.digitalocean.com/pricing/droplets), read 16 Dec 2026 |
| DigitalOcean 4 vCPU / 8 GB | USD 48 (BDT 5,988) | [PRIMARY] [DigitalOcean](https://www.digitalocean.com/pricing/droplets) |
| Alpha Net VPS, 2 core / 4 GB | BDT 2,500 | [SNIPPET] [Alpha Net](https://www.alpha.net.bd/VPS/Unmanaged/) |
| Diana Host BDIX NVMe, 2 core / 4 GB | BDT 3,499 plus 5% VAT | [SNIPPET] [WHTop](https://www.whtop.com/plans/dianahost.com/149139) |

**Economy**
- USD 1 = BDT 124.74 (10 December 2026) — [PRIMARY] [Bangladesh Bank](https://www.bb.org.bd/econdata/exchange_rate/exchange_rate_10_12_2026.pdf)
- Inflation in November 2026: 7.97% year on year, down from 8.27% in October and the first reading under 8% in 52 months. Non-food 9.26%; 12-month average 8.63%; wage growth 7.71% [SNIPPET] — [Financial Express](https://thefinancialexpress.com.bd/economy/inflation-drops-to-52-month-low-at-797pc), [UNB](https://unb.com.bd/category/Business/inflation-eases-in-november-12-month-average-falls-to-863-pc/202220)

### Inferences
- Worked example: 500 non-masking SMS a month at BDT 0.35 costs BDT 175 per shop, and 500 masking at 0.60 costs BDT 300. On a low-price plan this can exceed every other variable cost, so SMS should be metered or sold as credit.
- WhatsApp utility messages (about BDT 0.46-0.53) sit between non-masking and masking SMS, so WhatsApp receipts are affordable. WhatsApp marketing at BDT 9-10 is not, unless charged per message.
- At 2.5%, a BDT 500 monthly payment loses BDT 12.50; the percentage is the same for yearly payment, so the yearly saving is in failed renewals and collection work, not in gateway fees.
- With inflation near 8% and wages rising 7.7%, a price frozen for two years loses roughly 14% of its value. Cloud costs are in dollars.

### Gaps
- No official fee card from SSLCommerz, bKash, Nagad or ShurjoPay was found; get written quotes. Figures above come from competitors' or comparison blogs.
- Meta's own rate card was not opened; the two utility prices disagree.
- SMS prices: not stated whether VAT is included.

## 5. Willingness to pay and yearly discount

### Takeaway
No published survey or ARPU figure for Bangladeshi POS software was found. What exists is asking prices; the common world convention for yearly payment is "two months free" (16.7%).

### Cited Findings
- Asking prices: single-shop POS software about BDT 12,000-15,000 [SNIPPET] — [BDStall](https://www.bdstall.com/pos-software/1/); a monthly-subscription billing product at BDT 1,000, and one-time desktop packages at BDT 15,000-150,000 [SNIPPET] — [Bikroy](https://bikroy.com/computer-software/pos)
- The market is large: 7.8 million small and medium retailers [SNIPPET] — [MicroSave, 14 May 2026](https://www.microsave.net/2026/05/14/why-bangladeshs-supply-chains-still-run-on-cash-despite-digitization/); another report says about 7 million — [Dhaka Tribune](https://www.dhakatribune.com/business/424608/nbr-reaches-out-to-retailers-to-cover-revenue)
- Yearly discount: the most common is 16.7%, i.e. two months free [SNIPPET] — [Recurly](https://recurly.com/research/saas-benchmarks-for-subscription-plans)

| Vendor | Yearly saving | Source |
|---|---|---|
| Loyverse | 16.7% (USD 50 against 60) | [Loyverse](https://loyverse.com/pricing) |
| Zoho POS | up to 25% | [Zoho POS](https://www.zoho.com/en-us/pos/pricing.html) |
| Lightspeed | up to 18% | [Lightspeed](https://www.lightspeedhq.com/pos/retail/pricing/) |
| Odoo (Bangladesh tier, promo) | about 20% (7.25 against 9.10) | [OEC.sh](https://oec.sh/odoo-pricing/bangladesh.md) |

### Inferences
- A yearly discount of 15-20% matches both the global convention and the foreign products a shop could compare.
- Bangladeshi buyers are used to one-time software prices, so a yearly price near or below a one-time package may be easier to accept than its monthly equivalent. This is a hypothesis to test, not a finding.

### Gaps
- No ARPU, paying-customer count, churn or willingness-to-pay study for Bangladesh was found. The FES/SME Foundation study on ICT adoption by SMEs may hold spending data, but we could not extract it — [FES](https://library.fes.de/pdf-files/bueros/bangladesch/20011.pdf). Best filled by interviews with shop owners.
