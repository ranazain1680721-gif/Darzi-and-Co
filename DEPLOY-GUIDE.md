# Go Live Guide — Step by Step (No Developer Needed)

Your store is a normal, standard Node.js program. Any host can run it.
These steps use Render (free) — the same steps you already know from GitHub.

## Step 1 — Put these files on GitHub
1. Create a new repository on github.com (Public is fine).
2. Upload **the contents of this folder** (not the folder itself):
   `server.js`, `package.json`, `render.yaml`, `README.md`, this guide,
   and the `src`, `public` and `data` folders.
   - `package.json` must sit at the top level of the repository.
   - Upload in small batches if the browser upload stalls
     (files first, then one folder at a time).

## Step 2 — Create the service on Render
1. Go to dashboard.render.com → **New + → Web Service**.
2. Choose **Public Git Repository** (this avoids GitHub authorization
   problems) and paste your repository address, e.g.
   `https://github.com/YOUR-NAME/darzi-co-store`
3. Render reads `render.yaml` automatically. If it asks:
   - Build Command: *(leave empty)*
   - Start Command: `node server.js`
   - Instance Type: **Free**
4. Open **Environment** and add:
   - `OWNER_PASSWORD` = a password you choose (this is your Owner Panel password)
   - `NODE_VERSION` = `22`
   - Optional, for automatic WhatsApp login codes + order alerts: `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` from your Meta WhatsApp Cloud API app (see the README's WhatsApp section). Without them the store uses its built-in local mode — nothing breaks.
5. Click **Create Web Service** and wait for the first deploy to finish.

## Step 3 — Your store is live
- Render gives you an address like `https://darzi-co-store.onrender.com`.
  That is your public website — anyone can open it.
- Add one more Environment variable: `SITE_URL` = that exact address,
  then let it redeploy once. (This makes Google links and the sitemap exact.)

## Step 4 — Set up your shop (Owner Panel)
1. Open `YOUR-ADDRESS/owner` and log in with your `OWNER_PASSWORD`.
2. **Design & Settings**: add your phone, email and shop address; adjust
   colours and the announcement bar; save.
3. **Suits**: edit the starter suits — real names, prices, stock and photos.
4. **Discounts**: keep WELCOME10 or make your own code.
5. The Dashboard's **Go Live checklist** ticks items off as you finish them.

## Step 5 — The app
- Customers open the website, go to the **App** page, and tap
  **Install the App** — the store installs on their phone like an app.
- A Google Play Store app is a separate step: it needs your own domain and
  your own Google Play Developer account (one-time $25 to Google).

## Step 6 — Google (SEO) and AdSense
- SEO: after the site is live, go to Google Search Console, add your
  address, and submit `YOUR-ADDRESS/sitemap.xml`. Ranking starts after this.
- AdSense: apply at google.com/adsense with your live address. When Google
  approves you, paste the code they give you into
  **Owner Panel → Design & Settings → AdSense code**, and put the ads.txt
  line they give you in the file `public/ads.txt`, then redeploy.

## If something fails on Render
- Open the service → **Logs**. The store prints one clear line when it
  starts: "Darzi & Co. store running…". If deploy fails before that,
  the usual cause is a missing top-level `package.json` (Step 1) or
  Node version below 22 (Step 2, setting 4).
