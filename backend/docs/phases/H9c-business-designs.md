# H9c · Websites by kind of business

**Goal:** every kind of business in Bangladesh gets a website made for it, moving and quick, and the plan decides which.
**Status:** ✅ built and tested locally (17 Dec 2026)

## What there is

- **16 kinds of business** (`packages/core/src/business.ts`): electronics, fashion, grocery, pharmacy, restaurant, real estate, software, beauty, furniture, jewellery, clinic, education, travel, services, wholesale, general. Used at sign-up, in the shop's gallery and in Super Admin.
- **18 new themes, 18 templates and 18 palettes** (`business-designs.ts`), beside the 8, 8 and 16 from before. A `basic` design comes with every plan, `premium` with `plan_growth` and up. Super Admin → Store designs changes that for each plan or shop, filtered by business.
- **11 new sections:** menu, listings, services, packages, gallery, numbers, steps, questions, enquiry form, address and hours, moving words.
- **16 drawings in SVG** (`packages/storefront-ui/src/art.tsx`) stand in for a photo until the shop adds one. They take the shop's colours.
- **Messages from the website:** table `store_enquiries`, `POST /store/:slug/enquiries`, and Online store → Messages with a note and three states. The shop gets a notice.
- **Gallery in the theme editor** (`DesignGallery.tsx`), opened by "Choose a design". The preview scrolls to the section being edited.
- **Preview in Super Admin** (`DesignPreview.tsx`): any theme or template as a whole website, on phone, tablet and computer, in both languages, with a made-up shop.

## Rules

- **Nothing is claimed for a shop.** Listings, numbers, prices, photos and reviews start empty. The website leaves out an empty section; only the editor's preview shows examples, with a label that says so (`samples.ts`). Before publishing, the shop is told how many sections still have the design's own words.
- **Every plan with a website can use its designs,** change words and pictures, and hide sections. Adding, moving and removing sections is `storefront.builder` (`keepsDesign` in `themes.ts`, checked by the server).
- **Movement is CSS only:** transform, opacity and `offset-distance`. It is off when the visitor's device asks for less motion, and a shop can choose off, calm or lively.
- **A visitor's browser never downloads the templates.** It gets `looks.ts`. Texts of templates are for the editor and the API.
- Heading fonts are served by us and only load with a design that uses them. `fonts.css` has a stand-in of the same width for each, so nothing jumps.

## Adding a design

1. A palette, a theme and a template in `business-designs.ts`; the look in `looks.ts`.
2. `src/data/storeDesigns.test.ts` checks contrast, plan, links inside the page, icons, and that facts start empty. Change its counts.
3. Look at it at 390, 820 and 1280 px in English and Bangla.

## Verified

- 1,590 backend and 471 web and core tests, typechecks, RLS check, production builds.
- In Chrome, on the production build: all 26 templates at 1280 px, the 18 new ones at 390 px in Bangla, and a selection at 820 px. No crash, no sideways scrolling, layout shift under 0.1 everywhere and almost always 0. 60 frames a second with the processor slowed 4 times. These are laptop figures, not a real phone on a mobile network.
- A message sent from a website and read in the shop's inbox; a design chosen and published on the cheapest plan with a website.

## Not done

- Photos: a shop uploads its own. There is no stock photo library.
- Labels and prices of listings have one text for both languages.
