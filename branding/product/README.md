<p><img src="northpay-logo.svg" alt="NorthPay" height="64"></p>

# NorthPay product brand

The logo as it appears **inside the product** (Android app, merchant and admin portal, receipts and statements): bright blue + black on white, bright blue + white on dark. Vector versions traced from the approved artwork; use these files rather than screenshots.

Marketing material (banner, poster, pitch, social) uses the blue / white / yellow artwork in [`branding/`](../README.md).

| File | Use |
|---|---|
| `northpay-logo.svg` | Wordmark on light backgrounds |
| `northpay-logo-on-dark.svg` | Wordmark on dark backgrounds ("orth" in white) |
| `northpay-mark.svg` | The N-arrow mark alone |
| `northpay-icon.svg`, `northpay-icon-512.png` | App icon (store listings, decks) |
| `northpay-icon-compact.svg` | App icon with a larger mark, for favicons and other small sizes |
| `northpay-banner.jpg` | Product hero on dark ("Turn your phone into a payment terminal"), for the app store listing and in-product promos |

## Colours

| Name | Hex | Use |
|---|---|---|
| NorthPay blue | `#0869F6` | Logo, primary buttons and links (`--color-brand` in the portal, `NpColors.Cobalt` in the app) |
| Icon gradient | `#016BFD` → `#0141C7` | App icon background, top-left to bottom-right |
| Ink | `#111111` | "orth" in the wordmark |
| Night | `#10111A` | Dark backgrounds (banner) |

Leave clear space around the logo at least the height of the "o". Do not recolour, stretch or add effects.

## Where the brand is used

| Place | Files |
|---|---|
| Android launcher icon (adaptive, with monochrome layer) | `android-app/app/src/main/res/drawable/ic_launcher_*.xml` |
| Android logo in the app (activation, More) | `android-app/core/designsystem/src/main/res/drawable/np_logo_*.xml`, `component/Brand.kt` |
| Portal logo, favicon, Apple touch icon | `merchant-portal/components/brand/`, `merchant-portal/app/icon.svg`, `merchant-portal/app/apple-icon.png` |

`merchant-portal/components/brand/paths.ts` and the Android vector drawables hold the same traced paths as these SVGs. If the artwork changes, regenerate all three together.
