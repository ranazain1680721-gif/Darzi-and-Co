# Darzi & Co. — Standalone Store (Website + App + Owner Panel)

A complete, standalone online clothing store. It does **not** depend on Muse
or on any outside service to run: one Node.js program is the website, the
installable app (PWA), the owner panel and the database, all in this folder.
No `npm install` is needed — there are zero dependencies.

## Run it

You need Node.js 22 or newer (free from https://nodejs.org).

```
node server.js
```

Then open:

- Store: http://localhost:3000
- Owner Panel: http://localhost:3000/owner — first-run password: `change-me-now`

**Change the password before going live** by setting the `OWNER_PASSWORD`
environment variable on your hosting (see DEPLOY-GUIDE.md). On Windows, in the
same terminal window: `$env:OWNER_PASSWORD="your-password"` then `node server.js`.

**Sessions survive restarts (v8):** the owner login and all form (CSRF)
tokens are signed with a stable secret derived from `OWNER_PASSWORD`, and
the owner session is a signed cookie — so when your hosting sleeps or
restarts the server (common on free tiers), you stay logged in and any
form you had open still submits instead of failing with "form session has
expired". One consequence to know: **changing `OWNER_PASSWORD` logs out
every existing session and invalidates open forms** — that is expected;
just log in again with the new password. "Log out all sessions" in the
panel still works instantly (it rotates an internal session epoch).

**Login never blocked by an expired form (v8.1):** the login and
two-factor verify forms no longer depend on a form token at all, so the
owner can always sign in; every other form in the store and panel keeps
its full token (CSRF) protection exactly as before.

## Interface standard (2026-12-04 spec build)

The whole interface — storefront and Owner Panel — follows the owner's
Interface & Styling Specification:

- **Design system:** white background, spec CSS variables (emerald brand
  `#0f5132`, ink `#17211b`, soft `#f5f8f6`, warm `#f4efe8`, sale red
  `#b42318`), 1180px container, alternating white / soft-green / warm
  section backgrounds, cards 14px radius, buttons 8–10px.
- **Typography:** self-hosted fonts in `public/fonts/` — Manrope for body
  and UI, Cormorant Garamond for headings (variable woff2 files, no
  Google Fonts or any external request, so the store works fully offline).
- **Storefront:** emerald announcement bar (rotating messages, closable)
  plus a separate red sale strip with live countdown; sticky header with
  search, wishlist and bag count badges; mobile slide-in drawer menu and
  a mobile bottom navigation (Home / Women / Custom / Bag / Track Order);
  55/45 hero with trust strip; spec product cards (badges, wishlist heart,
  delivery + stock lines, Add to Bag + View Details); collection pages
  with pill season tabs and a mobile filter bottom-sheet with Apply/Reset
  and selected-filter chips; product page with gallery, size/fit button
  selectors, quantity stepper, detail accordions, sticky mobile purchase
  bar and related suits; separate Bag and Checkout pages with a progress
  indicator, delivery totals, coupon states, Pakistan mobile-number
  validation (03XXXXXXXXX) and duplicate-submit protection; order
  tracking with a status timeline; editorial article cards with reading
  time and table of contents; size guide with an inches/cm toggle;
  footer with newsletter signup (real, stored) and mobile accordions;
  floating WhatsApp button with a per-page pre-filled message (hidden
  until an admin number is saved); toast messages instead of pop-up
  alerts; custom 404 page.
- **Owner Panel:** left sidebar (drawer on mobile) with grouped sections;
  login with show/hide password, default-password warning in local mode
  and the two-factor code screen (expiry + attempts shown); dashboard
  with nine real-data metric cards, a 14-day visitor chart, top suits,
  recent orders and low-stock list; suits table with search/filters that
  becomes cards on mobile, and a sectioned suit form with a sticky save
  bar and unsaved-changes warning; order status badges with a
  confirmation step for Delivered/Returned; custom inbox with call /
  WhatsApp buttons and customer reference photos; Accounts with a month
  filter and CSV export; Analytics with 7/30/90-day ranges, mobile
  visitor share and CSV export; discount codes with copy button, usage
  counts and expiry dates (validated on the server); WhatsApp & Security
  page with API status, a test-message button, 2FA on/off and
  log-out-all-sessions; destructive actions ask in a confirmation modal.
- **Accessibility & motion:** skip link, visible focus rings, labelled
  controls, aria-live feedback for filters/bag/forms, ≥44px touch
  targets, skeleton loading on the bag, and full
  `prefers-reduced-motion` support. Breakpoints: 1200 / 1024 / 820 /
  640 / 360px; owner tables become cards below 820px.
- **Not in this build (deliberate):** one-click backup *restore* (restore
  stays a manual, verified file swap — see Backup in the panel), discount
  minimum-amount / usage-limit rules, per-size stock, and a real payment
  gateway (Phase 4 — see the payments note below).

## The store pages

Separate pages, nothing mixed: **Home** (hero + featured suits + the long SEO
guide with photos), **Women** and **Men** (each with Winter / Summer tabs),
**Trousers**, **Shirts**, **Designer Designs**, **Custom Designing** (Self-Made
Design Studio + Ready Designs gallery), a page for every suit, **Bag /
Checkout**, **Track Order**, **Articles**, **Size Guide**, and the footer pages
**About Us, Contact, Privacy Policy, Terms & Conditions**.

Every suit card shows its price, % OFF badge when on sale, star rating, and a
clear delivery line — "FREE delivery on this suit" or the exact charge. Sold
out suits say SOLD OUT; the last few say "Only X left". A page with no suits
yet shows a clean "Coming soon" note — never empty boxes.

## Owner Panel — what you control

- **Suits** — add / edit / delete unlimited suits. Each suit has a big photo
  section: **upload your own photo**, pick one of the store's photos, or paste
  an image address. Set its page (Women/Men), season, type, colours, prices
  (including sale price and your cost price), stock, sizes and delivery
  (free, or a charge in Rs).
- **Ready Designs** — designs for the gallery on the Custom Designing page,
  each with an "Order This Design" button for customers.
- **Orders** — change status (New → Confirmed → Stitched / Packed → Shipped →
  Delivered / Returned / Cancelled). Customers follow the same status on the
  Track Order page with their order code **and phone number**. Each order
  row links to its printable **Bill / Invoice**. Wallet orders show their
  Transaction ID with a one-click **Mark Paid** button.
- **Payments** — switch each payment method on/off, save your JazzCash /
  EasyPaisa account numbers for the TID flow, and (when you have one) your
  card gateway's details. See "Payments" below.
- **Manual Orders** — Orders → "Add Manual Order": add orders taken offline
  (walk-in, phone, WhatsApp). Pick catalogue suits (stock is reduced
  automatically and overselling is blocked) and/or free-text items with
  their own price and cost, plus delivery charge, discount, payment method
  and Paid/Unpaid. The order gets a `DC-M…` code and an **Offline** badge,
  and counts in Accounts exactly like an online order.
- **Custom Inbox** — custom-suit and ready-design requests.
- **Accounts** (separate section) — delivered count, returns, revenue, cost,
  gross profit, loss on returns, your expenses, net profit/loss. Add expenses
  as they happen; mark orders Delivered/Returned on the Orders page and the
  Accounts page updates itself.
- **Analytics** — visitors per day (chart), total orders, orders per 100
  views, top suits, and a "searched but not found" list that tells you what
  customers want stocked.
- **Discounts** — % OFF per suit (automatic badge) plus coupon codes
  (WELCOME10 = 10% is built in). A sale end date (Design & Colours) shows a
  live countdown bar on the store.
- **Design & Colours** — store name, announcement, theme colours (the
  background always stays white and text dark, so it is always readable),
  which pages are ON/OFF (turn Men OFF and the page, its menu link and its
  address all disappear), sale countdown, contact details, SEO title /
  description, the AdSense field, and the Privacy / Terms / About texts.
  The same page has **Services on/off** switches: WhatsApp floating button,
  newsletter signup, product reviews, custom-studio submissions and Ready
  Designs ordering — switch off anything you cannot offer and it disappears
  from the website.
- **WhatsApp & Security** — see below.
- **Social Media** — Facebook / Instagram links (shown in the footer) and
  your auto-post preference. Every suit page also has share buttons.
- **Backup** — one click downloads the whole database (.db) or a JSON export.
  Photos live in `public/images` (built-in) and `public/uploads` (your
  uploads) — copy those folders too for a complete backup.

## WhatsApp & two-factor login

Owner Panel → WhatsApp & Security has **three numbers**, each with its own
job:

1. **Main admin number** — receives the two-factor login code and the
   new-order alerts, and is the customer chat number if no support number
   is saved.
2. **Orders alert number 2** (optional) — e.g. a manager. Every new-order
   alert goes to this number as well as the main number.
3. **Support number** (optional) — the number customers chat to: the green
   floating button on every page and the Contact page use this number when
   it is saved, otherwise the main number.

**Two-factor owner login.** After your password, a 6-digit code is required
(expires in 10 minutes, max 5 attempts; the password itself is also
protected by a brute-force lockout).

**Connecting automatic WhatsApp (free Meta Cloud API).** The WhatsApp page
has a "Connect automatic WhatsApp" box with numbered steps: create a free
Meta app → add the WhatsApp product → add your number → paste the **Phone
Number ID** and **Access Token** into the page and Save. (Setting the
`WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` environment variables on the host
works too; the panel values win.) A **Send test message** button on the
page reports honestly whether the test reached your main number.

**How codes and alerts are sent — honestly:**

- With the Meta connection live, login codes and order alerts are sent
  automatically on WhatsApp to the main number (alerts also to number 2).
- Without it, the store runs in **simple mode** and fakes nothing: the
  login code is shown on the login screen itself (safe only on your own
  computer), and order alerts wait on the owner Dashboard with one
  one-tap "Send alert … on WhatsApp" button **per recipient number**.
- If no main number is saved at all, two-factor is off (password only), no
  alerts are queued and no WhatsApp button appears.

## Payments

Owner Panel → Payments controls everything, in plain words:

- **On/off per method** — COD, Card, Bank Transfer, JazzCash, EasyPaisa.
  A method that is OFF never appears at checkout (and the order API rejects
  it too). If **all** methods are off, checkout shows a "please contact us
  on WhatsApp to order" notice instead of a form.
- **JazzCash / EasyPaisa (TID flow)** — switch the method ON and save your
  own wallet account title + number. At checkout the customer is told to
  send the total to that number from their wallet app and must enter the
  **Transaction ID (TID)**. The order is saved as **Awaiting verification**
  with the TID shown in Orders; you check your wallet and press **Mark
  Paid**. If no number is saved, the method stays record-only, exactly as
  before.
- **Card (gateway)** — the Card option only appears at checkout when a real
  gateway's Merchant ID + API key + Secret are saved on the Payments page.
  This website never sees or stores card numbers or CVV — the gateway's own
  secure page takes them. **Gateway-ready callback:** the store accepts
  signed callbacks at `POST /payment/callback/<provider>`; the payload must
  carry `order_code`, `amount`, `status` and `signature`, where the
  signature is HMAC-SHA256 (hex) of the text `code:amount:status` using the
  saved secret. A correct "paid" callback marks the order Paid
  automatically. Until a real merchant account exists, no money moves —
  nothing is faked.

## Bill / Invoice

Every order has a clean bill at `/order/<code>/invoice`, linked from the
order confirmation page, the Track Order result and the Orders table in the
panel. It shows the store name, order code, date, customer, items,
delivery, discount, total, payment method and payment status, with a
**Download / Print Bill** button (the print layout hides the site chrome,
so the browser's "Save as PDF" produces a tidy bill).

## Security

- **CSRF tokens** on every form (owner panel and storefront) and on the
  storefront's AJAX calls — a form posted from another site is rejected
  with 403.
- **Security headers** on every response: content-security policy (the
  site's own inline scripts/styles are allowed, which the current design
  needs), `X-Frame-Options: SAMEORIGIN`, `nosniff`, strict referrer
  policy and a minimal permissions policy.
- **Tracking privacy:** the Track Order page now requires the order code
  **and** the phone number used in the order — both must match before
  anything is shown.
- **Login:** one generic error message, brute-force lockout (5 wrong
  passwords lock the IP for 10 minutes), the session id is regenerated at
  every login, and the session cookie is HttpOnly + SameSite=Lax.
- All v6 protections remain: output escaping (XSS), parameterised SQL,
  request-size limits and path-traversal blocks — all re-tested in v7.

## Social media auto-posting — honest note

Facebook / Instagram links and per-suit share buttons work today. Fully
automatic posting of new suits to Facebook / Instagram needs (1) this store
live on its own public domain and (2) Meta's approval of a Facebook app
connected to your Page. Your on/off preference is saved in the Social Media
section so it can be connected later without changing the store.

## Google AdSense — honest note

- The store is *ready* for AdSense: it has real Privacy Policy, Terms &
  Conditions, About Us and Contact pages, original articles, and an
  `/ads.txt` file with a placeholder line for your publisher ID.
- Approval is **Google's decision**, not a switch in this file. Google
  normally requires the store to be live on its **own domain** with original
  content before approving.
- After approval: paste the AdSense code AdSense gives you into Owner Panel →
  Design & Colours → "Google AdSense code". It loads **only** on the Home and
  Article pages (never on the bag, checkout or owner pages), and article
  pages show a clearly marked advertisement slot. Also replace the
  placeholder line in `ads.txt` (served at `/ads.txt`) with the exact line
  AdSense gives you.

## Photos in this file

All layout and catalogue photos are the store's own original image files in
`public/images` (women-winter.jpg, women-summer.jpg, men-suit.jpg,
men-summer.jpg, designer-board.jpg, custom-emerald.jpg, hero-suit.webp,
women-winter.webp, women-summer.webp, men-kurta.webp, men-waistcoat.webp,
designer-design.webp, custom-fabric.webp, trousers-shirts.webp) — no stock or
dummy hotlinks. Replace them any time from the Owner Panel.

## Growing bigger (scale) — honest note

This build comfortably serves a normal shop's daily traffic (tested: 500
requests at 50-at-a-time with zero errors, and 12 simultaneous orders against
a stock of 4 produced exactly 4 orders and 8 clean "only 0 left" replies).
If one day lakhs of visitors arrive at the same moment, the path is: put a
free CDN (e.g. Cloudflare) in front, move to a paid always-on host, and later
split the database to a server database — the page structure and owner panel
would not need to change.

## Files

- `server.js` — the whole server (routes, checkout, owner panel, security)
- `src/db.js` — database (built-in SQLite, `data/store.db`, created on first run)
- `src/seed.js` — starter catalogue, articles and settings (first run only)
- `src/render.js` — store pages · `src/owner.js` — owner panel pages
- `src/whatsapp.js` — WhatsApp Cloud API + wa.me helpers
- `public/` — styles, client JS, self-hosted fonts (`fonts/`), photos (`images/`), your uploads (`uploads/`), app icons
- `DEPLOY-GUIDE.md` — step-by-step: putting this store on the public internet
- `.env.example` — all environment settings in one place

## v9 — what is new

- **Stock section** (Owner Panel → Stock): every suit's stock in one place, low/out-of-stock rows highlighted, quick +1 / −1 and set-value with Save. The shop shows "Sold Out" at 0.
- **Paid ↔ Unpaid is reversible** on Orders, and **advance / partial payments** can be recorded per order ("Amount received so far") — the balance due shows on the order, and reaching the full total marks it Paid.
- **Delivery amount at Delivered**: the status form asks what you paid the courier and stores it on the order. If that order is later **Returned**, the amount appears in Accounts as **"Delivery loss on returns"** and reduces net profit.
- **Accounts, upgraded**: expense entries are **editable** (not just deletable) and have **categories** (Stitching, Fabric, Courier, Rent, Utilities, Advertising, Other — add your own). The main page is a **summary only**: compact cards (including **To Receive** / **To Pay**), this-month-vs-last-month comparison, spend by category, a per-suit profit table, and the **Khata list**. A **Daily Cash Book** (cash in / out / balance per day) and a fuller **accountant CSV export** (delivered orders, returns with delivery loss, expenses by category, khata balances) are one click away.
- **Khata (individual ledgers)**: add any person — worker, supplier, customer, owner — and open their own sheet: entries in **Given** / **Received** columns with a running balance (To Receive / To Pay), one simple add-entry form, and entries can be edited. Khata totals feed the Accounts summary, the cash book and the export.
- **Ready Designs — up to 3 photos** per design (upload / store photo / URL per slot), shown in the design gallery and on the Custom page.
- **Custom Studio section** (Owner Panel → Custom Studio): manage the stitching **quality options** (name + stitching amount), the **cloth catalogue** (cloth name + colour swatch code + amount) and the **design detail option lists** (Neckline, Sleeve Style, Button Type — one option per line).
- **Custom form, upgraded**: customers pick a cloth from the catalogue (colour swatch + price shown) with a **live estimate** (cloth + stitching), or — if their cloth is not listed — pick a **theme colour** instead. Measurements are **separate labelled boxes** (Chest, Shoulder, Sleeve Length, Shirt Length, Waist, Hip, Trouser Length, Neck), design details are selectable, and customers can attach **up to 3 reference photos**. Everything is stored on the request and shown in the Custom Inbox.
- **Analytics** also shows the **best-selling suit**, the **most-returned suit** and the **most-viewed suits** (from suit page views).
- **Automatic backup to Gmail** (Owner Panel → Backup): enter your Gmail address and a **Gmail App Password**, choose daily or weekly, switch it ON, and the store emails itself a full backup (database + JSON export) on schedule; "Send Backup Now" tests it immediately and the last result is always shown honestly. An App Password needs **2-Step Verification** turned on in your Google account (Google account → Security → App passwords). The App Password is stored **only in this store's own database**, is never shown again after saving, and is excluded from the JSON export.
- **Forgot password**: the login page's "Forgot password?" link sends a 6-digit code to your saved admin WhatsApp number (shown on screen in local mode, like the sign-in code). Entering it lets you set a **new password**, which is stored hashed in the store and then works **instead of** the hosting password; the `OWNER_PASSWORD` environment variable stays as the fallback (changing it on the hosting always works, and removes the need for the stored one). If no admin WhatsApp number is saved, the page says honestly that recovery is unavailable there and to change `OWNER_PASSWORD` on the hosting.
- **Mobile home page** is shorter: fewer suits per section on phones (the rest are one tap away in the collection), the long article sits behind a "Read more" button, sections are tighter, and buttons are slightly smaller on small screens. Desktop is unchanged.
- **WhatsApp button**: the floating WhatsApp button appears on every shop page as soon as a main or support number is saved in the panel (and disappears if the numbers are removed).
- `src/backup-mail.js` — the zero-dependency Gmail sender (SMTP over TLS) used by the automatic backup.
