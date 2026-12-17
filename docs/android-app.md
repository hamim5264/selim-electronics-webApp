# Android app for Google Play

The web app can already be installed from the browser (menu of the signed-in person, "Install as an app"): own icon, own
window, opens without internet. This page is for the next step, an app in the Play Store. It shows the same web app, so
one change on the server changes both. Nothing here is built yet, because it needs two things we don't have:

1. the live domain, with HTTPS (called `DOMAIN` below);
2. a Google Play developer account (paid once, with an identity check).

There are two ways. Take the first one unless the app needs something a browser can't do.

| | Trusted Web Activity (TWA) | Capacitor |
|---|---|---|
| What it is | Chrome shows our site full screen inside an Android app | A native app with a web view and plugins |
| Work | About a day | Several days, then upkeep with each Android version |
| Offline till, service worker, sign-in | As in Chrome, nothing to change | Must be tested again in the web view |
| Built-in POS printer, NFC and the like | Through RawBT, as now | Through native plugins |

## What the web app already gives

- `https://DOMAIN/api/v1/app.webmanifest?base=/`: the platform's app. It opens `/signin?app=1`, which sends somebody who
  is signed in to the shop they used last. **Use this one for the store.** Name and icon come from Super Admin, Settings.
- `https://DOMAIN/api/v1/shops/SHOP/app.webmanifest?base=/`: one shop's own app, for a shop that wants its own listing.
- Icons of 192 and 512 px, also "maskable" ones for round icons.

Use another `base` only when the web app doesn't live at the root of the domain.

## A. Trusted Web Activity, step by step

You need Node.js, and a JDK and the Android SDK, which Bubblewrap offers to download.

1. Check the site first. Open `https://DOMAIN` in Chrome, developer tools, Application, Manifest: no errors, and the
   install icon shows.
2. Make the project in a folder outside this repository:

   ```bash
   npm install -g @bubblewrap/cli
   mkdir shop-android && cd shop-android
   bubblewrap init --manifest="https://DOMAIN/api/v1/app.webmanifest?base=/"
   ```

   Answers that matter:
   - Application ID: for example `com.yourcompany.pos`. It can never be changed after the first upload.
   - Display mode: `standalone`. Status bar colour: `#ffffff`.
   - Signing key: let it make a new one. **Keep the file `android.keystore` and both passwords in the password manager.**
     Never commit them.
3. Build:

   ```bash
   bubblewrap build
   ```

   This gives `app-release-signed.apk` (to try on a phone) and `app-release-bundle.aab` (for the store).
4. Prove that the app and the domain belong together, or Chrome shows its address bar inside the app. Put this at
   `https://DOMAIN/.well-known/assetlinks.json` (in the web app: `public/.well-known/assetlinks.json`):

   ```json
   [{
     "relation": ["delegate_permission/common.handle_all_urls"],
     "target": {
       "namespace": "android_app",
       "package_name": "com.yourcompany.pos",
       "sha256_cert_fingerprints": ["FINGERPRINT_OF_YOUR_KEY", "FINGERPRINT_OF_GOOGLES_KEY"]
     }
   }]
   ```

   - Your key: `keytool -list -v -keystore android.keystore -alias android`, the SHA256 line.
   - Google's key: Play Console, your app, App signing, after the first upload. Google signs the app again, so **both**
     are needed. Forgetting the second one is the usual reason for an address bar in the store version.
   - The file must answer 200 with `application/json`, without a redirect. The web server's catch-all rule
     (`/* → /index.html`) must not swallow `/.well-known/`.
5. Try it: `bubblewrap install` with a phone on USB. Check that there is no address bar, that sign-in stays after
   closing, that a sale without internet is kept and sent later, that a receipt prints, that the camera scans, and that
   the back button works.
6. In the Play Console: create the app, upload the `.aab` to Internal testing, and fill in the store listing
   (512 px icon, 1024 × 500 px picture, at least two screenshots, short and full description in Bangla and English),
   the privacy policy (`https://DOMAIN/privacy`), Data safety (names, phone numbers, purchase history; sent encrypted;
   can be deleted on request) and App access (a working test sign-in for the reviewers). A new personal account has to
   run a closed test with real testers before it may publish; the console says how many and how long.
7. Later versions: raise the version with `bubblewrap update`, build, upload. Only needed when the name, icon, colours or
   Google's required Android version change. New screens arrive through the website.

### Payments inside the app

Google has its own rules for digital subscriptions bought inside an app. Our plans are paid with Bangladeshi methods on
the billing page. Read the current Payments policy before publishing. If it is a problem, the safe way is to hide "Pay"
in the store version and let owners pay on the website: the app can be recognised by the `?app=1` it starts with or by
`document.referrer` beginning with `android-app://`.

## B. Capacitor, only for native hardware

```bash
npm create @capacitor/app@latest shop-android
cd shop-android
npm install @capacitor/android
npx cap add android
```

In `capacitor.config.ts` point it at the live site, so the sign-in cookie stays on our own domain:

```ts
export default {
  appId: "com.yourcompany.pos",
  appName: "Shop",
  webDir: "www", // a small page for "no internet" on the very first start
  server: { url: "https://DOMAIN/signin?app=1", allowNavigation: ["DOMAIN"] },
};
```

Then `npx cap sync`, `npx cap open android`, and build the signed bundle in Android Studio (Build, Generate Signed App
Bundle). The store steps are the same as in A6; `assetlinks.json` is only needed for links that open the app. Test the
service worker, IndexedDB (the offline sales) and downloads again: a web view is not Chrome. Google also refuses apps
that are only a website in a frame, so this way makes sense only together with a real native function.

## Before the first upload

- [ ] The domain is live with HTTPS and the manifest has no errors
- [ ] The name and icon in Super Admin are the final ones
- [ ] `android.keystore` and its passwords are stored in two safe places
- [ ] `assetlinks.json` has both fingerprints and opens in a browser
- [ ] The test sign-in for the reviewers works on a shop with example data
- [ ] The Payments policy was read and a decision was made
