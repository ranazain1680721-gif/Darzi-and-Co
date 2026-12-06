import { createServer } from "node:http";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";
import { extname, join, dirname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { db, getSettings, setSetting, slugify, listSetting, objSetting, DEFAULT_QUALITIES, DEFAULT_CLOTH_CATALOGUE, DEFAULT_DESIGN_OPTIONS, DEFAULT_EXPENSE_CATEGORIES, MEASUREMENT_FIELDS } from "./src/db.js";
import { seed } from "./src/seed.js";
import * as R from "./src/render.js";
import * as O from "./src/owner.js";
import { sendWhatsApp, waLink, waNumber, cloudConfigured } from "./src/whatsapp.js";
import { sendBackupEmail } from "./src/backup-mail.js";

seed();
const root = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || "change-me-now";
// (v8) Owner sessions and 2FA pending state are stateless signed cookies —
// see the signing block below. Nothing auth-related lives in memory, so a
// server restart never logs the owner out or kills an open form.

const siteUrl = (req) => {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const host = req.headers.host || "localhost";
  const proto = req.headers["x-forwarded-proto"] || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
};
const loginFails = new Map(); // ip -> [failed-login timestamps] (brute-force guard)
const reviewHits = new Map(); // "ip|productId" -> last review time (spam guard)
const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
const send = (req, res, status, type, body) => {
  const headers = { "Content-Type": type, ...SEC_HEADERS };
  if (req._cidNew) {
    // Merge with any Set-Cookie a handler already queued (e.g. the 2FA
    // pending cookie on the login response) instead of overwriting it.
    const c = `cid=${req._cid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=31536000`;
    const prev = res.getHeader("Set-Cookie");
    headers["Set-Cookie"] = prev ? [].concat(prev, c) : c;
  }
  if (type.startsWith("text/html")) headers["Cache-Control"] = "no-cache";
  let data = body;
  if (typeof body === "string" && body.length > 1024 && /^(text\/|application\/(json|xml|manifest))/.test(type)
      && String(req.headers["accept-encoding"] || "").includes("gzip")) {
    data = gzipSync(body);
    headers["Content-Encoding"] = "gzip";
    headers["Vary"] = "Accept-Encoding";
  }
  res.writeHead(status, headers);
  res.end(data);
};
const html = (req, res, body, status = 200) =>
  send(req, res, status, "text/html; charset=utf-8", typeof body === "string" ? body.split("__CSRF__").join(req._csrfPage || "") : body);
const json = (req, res, body, status = 200) => send(req, res, status, "application/json", JSON.stringify(body));
const redirect = (res, to) => { res.writeHead(302, { Location: to }); res.end(); };

async function bodyBuffer(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 8e6) { const e = new Error("too large"); e.status = 413; throw e; }
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
// Stateless auth + CSRF (v8): the signing secret is STABLE — derived from
// OWNER_PASSWORD, not per-boot randomness — so CSRF tokens and the signed
// owner-session cookie stay valid across server restarts (free-tier hosts
// sleep and recycle the process; with a per-boot secret every open form
// died with "form session has expired" and the owner was logged out).
// Changing OWNER_PASSWORD rotates this secret and therefore invalidates
// all existing sessions and form tokens — acceptable and expected.
// CSRF tokens are HMACs of the visitor cookie (customers) or the owner
// session id (panel). Forms carry the token in a hidden field; app.js
// sends it as a header.
const SIGNING_SECRET = createHash("sha256").update(OWNER_PASSWORD + "::darzi-co-signing-v1").digest();
const csrfFor = (base) => createHmac("sha256", SIGNING_SECRET).update(base).digest("hex");
const signValue = (obj) => {
  const payload = Buffer.from(JSON.stringify(obj)).toString("base64url");
  return payload + "." + createHmac("sha256", SIGNING_SECRET).update(payload).digest("hex");
};
const readSigned = (raw) => {
  if (!raw || typeof raw !== "string") return null;
  const dot = raw.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = raw.slice(0, dot), sig = raw.slice(dot + 1);
  const expected = createHmac("sha256", SIGNING_SECRET).update(payload).digest("hex");
  const a = createHash("sha256").update(sig).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return null; }
};
// "Log out all sessions" bumps this epoch in the settings table; signed
// session cookies carry the epoch they were issued under and stop working
// as soon as it no longer matches.
const sessionEpoch = () => {
  const v = Number(getSettings().session_epoch || 1);
  return Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1;
};
function checkCsrf(req, fields) {
  if (req.method !== "POST") return;
  if ((req.url || "").startsWith("/payment/callback")) return; // gateway server-to-server, HMAC-signed instead
  // (v8.1) The two pre-auth POSTs are exempt from the token check. Login CSRF
  // is not a meaningful attack against a single-owner panel: the password is
  // protected by the brute-force lockout and optional 2FA, and the 2FA verify
  // is itself gated by the unguessable signed pending cookie (HttpOnly,
  // SameSite=Lax). Exempting them removes a whole class of "form session has
  // expired" dead-ends at the door. CSRF stays enforced on EVERY other POST,
  // including all owner panel actions, checkout and the APIs.
  const reqPath = (req.url || "").split("?")[0];
  // (v9) The password-reset POSTs join the exemption for the same reason:
  // they are pre-authentication and gated by the unguessable signed pending
  // cookie + the WhatsApp code itself, never by a form token.
  if (reqPath === "/owner/login" || reqPath === "/owner/verify" || reqPath === "/owner/forgot" || reqPath === "/owner/reset") return;
  const sent = String((fields && fields._csrf) || req.headers["x-csrf-token"] || "");
  const ok = (req._csrfTokens || []).some((t) => {
    const a = createHash("sha256").update(sent).digest();
    const b = createHash("sha256").update(t).digest();
    return timingSafeEqual(a, b);
  });
  if (!ok) { const e = new Error("csrf"); e.status = 403; throw e; }
}
async function bodyParams(req) {
  const rawBuf = await bodyBuffer(req);
  const type = req.headers["content-type"] || "";
  if (type.includes("multipart/form-data")) {
    const boundary = "--" + (type.split("boundary=")[1] || "");
    const raw = rawBuf.toString("latin1");
    const fields = {}; const files = {}; let file = null;
    for (const part of raw.split(boundary)) {
      if (!part.includes("Content-Disposition")) continue;
      const headEnd = part.indexOf("\r\n\r\n");
      if (headEnd < 0) continue;
      const head = part.slice(0, headEnd);
      const nameM = head.match(/name="([^"]+)"/);
      if (!nameM) continue;
      const name = nameM[1];
      const fileM = head.match(/filename="([^"]*)"/);
      let bodyStr = part.slice(headEnd + 4);
      if (bodyStr.endsWith("\r\n")) bodyStr = bodyStr.slice(0, -2);
      if (fileM) {
        if (fileM[1]) { const rec = { field: name, filename: fileM[1], data: Buffer.from(bodyStr, "latin1") }; files[name] = rec; file = rec; }
      } else fields[name] = Buffer.from(bodyStr, "latin1").toString("utf8");
    }
    const out = { ...fields, __file: files.photo || null, __files: files };
    checkCsrf(req, out);
    return out;
  }
  const raw = rawBuf.toString("utf8");
  if (type.includes("application/json")) {
    if (!raw) { checkCsrf(req, {}); return {}; }
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { const e = new Error("invalid json"); e.status = 400; throw e; }
    checkCsrf(req, parsed);
    return parsed;
  }
  // urlencoded — repeated keys (e.g. name="p_id[]") collect into arrays.
  const out = {};
  for (const [k, v] of new URLSearchParams(raw)) {
    if (k in out) { if (Array.isArray(out[k])) out[k].push(v); else out[k] = [out[k], v]; }
    else out[k] = v;
  }
  checkCsrf(req, out);
  return out;
}
const cookies = (req) => Object.fromEntries((req.headers.cookie || "").split(";").map((x) => x.trim().split("=")).filter((x) => x.length === 2));
// Queue a Set-Cookie without clobbering ones a handler already queued
// (a single response may set the pending + owner + cid cookies together).
function queueCookie(res, str) {
  const prev = res.getHeader("Set-Cookie");
  res.setHeader("Set-Cookie", prev ? [].concat(prev, str) : str);
}
// Owner session = signed cookie: base64url({uid, sid, epoch, exp}) + HMAC.
// Verified fresh on every request; no server-side session store, so it
// survives restarts. Expiry ~7 days; "logout all" bumps the epoch.
function parseOwnerSession(req) {
  const p = readSigned(cookies(req).owner);
  if (!p || p.uid !== "owner" || !p.sid || !(Number(p.exp) > Date.now())) return null;
  if (p.epoch !== sessionEpoch()) return null;
  return p;
}
const isOwner = (req) => !!parseOwnerSession(req);
// (v9) Effective password: a password set through "Forgot password?" is
// stored as a SHA-256 hash in settings (pw_override_hash) and wins; the
// OWNER_PASSWORD environment variable stays the fallback (and the way back
// in if the override is ever lost with the database).
function passwordOk(password) {
  const override = String(getSettings().pw_override_hash || "");
  const expectedHex = override || createHash("sha256").update(OWNER_PASSWORD).digest("hex");
  const a = createHash("sha256").update(createHash("sha256").update(String(password)).digest("hex")).digest();
  const b = createHash("sha256").update(expectedHex).digest();
  return timingSafeEqual(a, b);
}
const usingDefaultPw = () => OWNER_PASSWORD === "change-me-now" && !getSettings().pw_override_hash;
function startSession(req, res) {
  const payload = {
    uid: "owner",
    sid: randomBytes(18).toString("hex"), // fresh id per login; panel CSRF tokens derive from it
    epoch: sessionEpoch(),
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  queueCookie(res, `owner=${signValue(payload)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`);
}
const clearOwnerCookie = (res) => queueCookie(res, "owner=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
async function saveUpload(file) {
  if (!file || !file.data || !file.data.length) return "";
  const ext = (extname(file.filename || "").toLowerCase() || ".jpg").replace(/[^.a-z0-9]/g, "");
  if (![".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"].includes(ext)) return "";
  const name = Date.now().toString(36) + "-" + randomBytes(3).toString("hex") + ext;
  await mkdir(join(root, "public", "uploads"), { recursive: true });
  await writeFile(join(root, "public", "uploads", name), file.data);
  return "/uploads/" + name;
}
const activeProducts = () => db.prepare("SELECT * FROM products WHERE active=1 ORDER BY id").all();
const allProducts = () => db.prepare("SELECT * FROM products ORDER BY id").all();
const productById = (id) => db.prepare("SELECT * FROM products WHERE id=?").get(Number(id));
const seasonFilter = (list, season) =>
  season === "Winter" || season === "Summer" ? list.filter((p) => p.season === season || p.season === "All Season") : list;
const recordView = (req, path) => {
  const ua = /Mobi|Android|iPhone|iPad/i.test(req.headers["user-agent"] || "") ? "mobile" : "desktop";
  try { db.prepare("INSERT INTO page_views(day,path,ua) VALUES(date('now'),?,?)").run(path, ua); } catch {}
};

const MIME = { ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".woff2": "font/woff2" };
async function serveStatic(req, res, pathname) {
  const file = normalize(join(root, "public", pathname));
  if (!file.startsWith(join(root, "public"))) return false;
  try {
    const st = await stat(file);
    const etag = `W/"${st.size}-${Math.floor(st.mtimeMs)}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { "ETag": etag, "Cache-Control": "public, max-age=86400" });
      res.end(); return true;
    }
    const data = await readFile(file);
    const type = MIME[extname(file)] || "application/octet-stream";
    // (v9 perf) Gzip static text assets (CSS/JS/SVG/HTML-ish) when the
    // browser accepts it — the stylesheet alone drops from ~73 KB to
    // ~13 KB on the wire, which matters on a free server + slow phones.
    // The ETag stays the file's own tag, so 304 revalidation still works.
    if (/\bgzip\b/.test(String(req.headers["accept-encoding"] || "")) && /^(text\/|application\/(javascript|manifest))/.test(type) && data.length > 1024) {
      const gz = gzipSync(data);
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "public, max-age=86400", "ETag": etag, "Content-Encoding": "gzip", "Vary": "Accept-Encoding", ...SEC_HEADERS });
      res.end(gz); return true;
    }
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "public, max-age=86400", "ETag": etag, ...SEC_HEADERS });
    res.end(data); return true;
  } catch { return false; }
}

function manifest(s) {
  return JSON.stringify({
    name: s.store_name, short_name: s.store_name, start_url: "/", scope: "/", display: "standalone",
    background_color: "#ffffff", theme_color: s.primary_colour,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  });
}

// ---------- (v9) Gmail backup: one honest send, used by the panel's
// "Send backup now" button and by the hourly schedule check below.
async function runGmailBackup(kind) {
  const st = getSettings();
  const to = String(st.backup_gmail || "").trim();
  const appPw = String(st.backup_app_password || "").trim();
  if (!to || !appPw) {
    const msg = "Not sent — add your Gmail address and App Password first, then save.";
    setSetting("backup_last_status", msg);
    return msg;
  }
  try { db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); } catch { /* best effort */ }
  let dbBytes;
  try { dbBytes = readFileSync(DB_FILE); }
  catch (e) { const msg = "Not sent — the database file could not be read: " + e.message; setSetting("backup_last_status", msg); return msg; }
  const dump = {};
  for (const t of ["settings", "products", "orders", "custom_requests", "discount_codes", "articles", "reviews", "ready_designs", "expenses", "persons", "khata_entries"]) {
    try { dump[t] = db.prepare(`SELECT * FROM ${t}`).all(); } catch { dump[t] = []; }
  }
  if (Array.isArray(dump.settings)) dump.settings = dump.settings.filter((r) => r.key !== "backup_app_password" && r.key !== "pw_override_hash");
  const jsonText = JSON.stringify({ exported_at: new Date().toISOString(), tables: dump }, null, 2);
  const day = new Date().toISOString().slice(0, 10);
  const r = await sendBackupEmail({
    gmail: to, appPassword: appPw,
    subject: `Darzi & Co. store backup — ${day} (${kind === "manual" ? "manual test" : "automatic"})`,
    text: `Hello,\n\nAttached is a backup of your Darzi & Co. store (${kind === "manual" ? "sent by the Send Backup Now button" : "sent automatically on schedule"}).\n\n- store.db — the full database (restore by replacing data/store.db while the store is stopped, see DEPLOY-GUIDE.md)\n- darzi-co-export.json — a readable copy of every table\n\nProduct photos live in the public/images and public/uploads folders — copy those too for a complete backup.\n\nKeep this email safe.`,
    attachments: [
      { filename: `store-${day}.db`, content: dbBytes },
      { filename: `darzi-co-export-${day}.json`, content: Buffer.from(jsonText, "utf8") },
    ],
  });
  if (r.sent) {
    setSetting("backup_last_sent", new Date().toISOString());
    setSetting("backup_last_status", "Sent to " + to + " on " + day + " (" + (kind === "manual" ? "manual test" : "automatic") + ").");
    return "Backup sent to " + to + ". Check your Gmail inbox.";
  }
  setSetting("backup_last_status", "FAILED on " + day + ": " + r.error);
  return "Backup was NOT sent: " + r.error;
}

// Hourly check: send the automatic Gmail backup when it is due (daily =
// 24h since the last successful send, weekly = 7 days). unref() so the
// timer never keeps the process alive on its own.
setInterval(async () => {
  try {
    const st = getSettings();
    if (st.backup_on !== "1") return;
    if (!st.backup_gmail || !st.backup_app_password) return;
    const last = Date.parse(st.backup_last_sent || "");
    const dueMs = st.backup_freq === "daily" ? 24 * 3600 * 1000 : 7 * 24 * 3600 * 1000;
    if (!Number.isFinite(last) || Date.now() - last >= dueMs) await runGmailBackup("auto");
  } catch { /* a failed scheduled send must never crash the store */ }
}, 3600 * 1000).unref();

async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  const path = url.pathname;
  const s = getSettings();
  const base = siteUrl(req);
  // CSRF context: visitor id cookie + acceptable tokens for this request.
  const ck = cookies(req);
  req._cid = ck.cid || randomBytes(16).toString("hex");
  req._cidNew = !ck.cid;
  req._ownerSession = parseOwnerSession(req);
  req._csrfTokens = [csrfFor("csrf:" + req._cid)];
  if (req._ownerSession) req._csrfTokens.push(csrfFor("csrf:owner:" + req._ownerSession.sid));
  req._csrfPage = req._ownerSession ? csrfFor("csrf:owner:" + req._ownerSession.sid) : req._csrfTokens[0];

  if (path === "/manifest.webmanifest") return send(req, res, 200, "application/manifest+json", manifest(s));
  if (path === "/robots.txt") return send(req, res, 200, "text/plain", `User-agent: *\nAllow: /\nDisallow: /owner\nSitemap: ${base}/sitemap.xml\n`);
  if (path === "/ads.txt") return send(req, res, 200, "text/plain",
    `# Darzi & Co. — ads.txt\n# After Google AdSense approves this website, replace the line below with the exact line AdSense gives you, for example:\n# google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0\n# (Your publisher ID starts with "pub-" — paste it exactly as AdSense shows it.)\n`);
  if (path === "/sitemap.xml") {
    const urls = ["/", "/women", "/men", "/trousers", "/shirts", "/designer", "/custom", "/articles", "/track", "/size-guide", "/install", "/privacy", "/terms", "/about", "/contact",
      ...activeProducts().map((p) => "/product/" + p.slug),
      ...db.prepare("SELECT slug FROM articles").all().map((a) => "/articles/" + a.slug)];
    return send(req, res, 200, "application/xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${base}${u}</loc></url>`).join("")}</urlset>`);
  }
  if (await serveStatic(req, res, path)) return;

  // ---------- public pages ----------
  if (req.method === "GET" && path === "/") {
    recordView(req, "/");
    const seoArticle = s.seo_article_slug ? db.prepare("SELECT * FROM articles WHERE slug=?").get(s.seo_article_slug) : null;
    return html(req, res, R.homePage(s, activeProducts(), seoArticle, base));
  }
  if (req.method === "GET" && (path === "/women" || path === "/men")) {
    const gender = path === "/women" ? "Women" : "Men";
    if (!R.pageOn(s, gender.toLowerCase())) return redirect(res, "/");
    recordView(req, path);
    const season = url.searchParams.get("season") || "";
    const isNew = url.searchParams.get("new") === "1";
    let list = seasonFilter(activeProducts().filter((p) => p.gender === gender), season);
    if (isNew) list = [...list].sort((a, b) => b.id - a.id);
    return html(req, res, R.genderPage(s, gender, list, season, base, isNew ? "new" : ""));
  }
  if (req.method === "GET" && (path === "/trousers" || path === "/shirts")) {
    const kind = path.slice(1);
    if (!R.pageOn(s, kind)) return redirect(res, "/");
    recordView(req, path);
    const season = url.searchParams.get("season") || "";
    const isNew = url.searchParams.get("new") === "1";
    const needle = kind === "trousers" ? "trouser" : "shirt";
    let list = seasonFilter(activeProducts().filter((p) => (p.category + " " + p.name).toLowerCase().includes(needle)), season);
    if (isNew) list = [...list].sort((a, b) => b.id - a.id);
    return html(req, res, R.itemPage(s, kind, list, season, base, isNew ? "new" : ""));
  }
  if (req.method === "GET" && path === "/sale") {
    recordView(req, path);
    const list = activeProducts().filter((p) => p.sale_price > 0 && p.sale_price < p.price);
    return html(req, res, R.salePage(s, list, base));
  }
  if (req.method === "GET" && path === "/designer") {
    if (!R.pageOn(s, "designer")) return redirect(res, "/");
    recordView(req, path);
    const designs = db.prepare("SELECT * FROM ready_designs WHERE active=1 ORDER BY id").all();
    return html(req, res, R.designerPage(s, designs, base));
  }
  if (req.method === "GET" && path === "/custom") {
    if (!R.pageOn(s, "custom")) return redirect(res, "/");
    recordView(req, path);
    const designs = db.prepare("SELECT * FROM ready_designs WHERE active=1 ORDER BY id").all();
    const chosenId = Number(url.searchParams.get("design") || 0);
    const chosen = chosenId && R.svcOn(s, "ready_order") ? designs.find((d) => d.id === chosenId) : null;
    const studio = {
      qualities: listSetting(s, "custom_qualities", DEFAULT_QUALITIES),
      catalogue: listSetting(s, "cloth_catalogue", DEFAULT_CLOTH_CATALOGUE),
      designOptions: objSetting(s, "design_options", DEFAULT_DESIGN_OPTIONS),
    };
    return html(req, res, R.customPage(s, designs, chosen, base, studio));
  }
  if (req.method === "POST" && path === "/custom") {
    const f = await bodyParams(req);
    if (!R.svcOn(s, "custom")) return html(req, res, R.simplePage(s, "Custom Orders Paused", "<p>Our tailoring studio is not taking new custom requests right now. Please browse the ready-to-wear collections, or message us on WhatsApp about a future order.</p>", path, base), 403);
    if (!f.name || !f.phone) return html(req, res, R.simplePage(s, "Missing details", "<p>Please go back and add your name and phone number.</p>", path, base), 400);
    const designId = Number(f.design_id) || 0;
    // (v9) Cloth catalogue choice — the estimate is recomputed HERE from
    // the panel-managed lists, never trusted from the browser.
    const catalogue = listSetting(s, "cloth_catalogue", DEFAULT_CLOTH_CATALOGUE);
    const qualities = listSetting(s, "custom_qualities", DEFAULT_QUALITIES);
    const designOptions = objSetting(s, "design_options", DEFAULT_DESIGN_OPTIONS);
    const choice = String(f.cloth_choice || "");
    const cloth = choice && choice !== "theme" ? catalogue.find((c) => c.id === choice) : null;
    const quality = qualities.find((q) => q.name === String(f.quality || "")) || qualities[0] || null;
    const estimate = (cloth ? Number(cloth.amount) || 0 : 0) + (quality ? Number(quality.price) || 0 : 0);
    // Structured measurements: separate boxes, stored as JSON AND folded
    // into the legacy free-text column so old displays keep working.
    const measObj = {};
    for (const [key, label] of MEASUREMENT_FIELDS) {
      const v = String(f["m_" + key] || "").trim().slice(0, 10);
      if (v) measObj[label] = v;
    }
    const measText = Object.entries(measObj).map(([k, v]) => `${k} ${v}`).join(", ");
    const extraNotes = String(f.measurements || "").slice(0, 300);
    const measurementsCol = [measText, extraNotes].filter(Boolean).join(" · ").slice(0, 300);
    // Design detail options (Neckline / Sleeve Style / Button Type…).
    const details = {};
    for (const group of Object.keys(designOptions)) {
      const field = "detail_" + group.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      const v = String(f[field] || "").trim().slice(0, 60);
      if (v) details[group] = v;
    }
    // Up to 3 reference photos.
    const refImgs = [];
    for (const key of ["photo", "photo2", "photo3"]) {
      const up = f.__files && f.__files[key] ? await saveUpload(f.__files[key]) : "";
      if (up) refImgs.push(up);
    }
    db.prepare(`INSERT INTO custom_requests(name,phone,email,fabric,colour,opacity,style,measurements,notes,design_id,reference_image,cloth_name,cloth_colour,quality_name,estimate,details,measurements_json,reference_images) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(String(f.name).slice(0, 80), String(f.phone).slice(0, 30), String(f.email || "").slice(0, 80),
        cloth ? cloth.name : (quality ? quality.name : ""), String(f.colour || "#0f5132"), Number(f.opacity) || 100,
        String(f.style || ""), measurementsCol, String(f.notes || "").slice(0, 500), designId, refImgs[0] || "",
        cloth ? cloth.name : "", cloth ? String(cloth.colour || "") : "", quality ? quality.name : "", estimate,
        JSON.stringify(details), JSON.stringify(measObj), JSON.stringify(refImgs));
    return html(req, res, R.simplePage(s, "Request Received", `<p>Thank you! Your custom suit request is in our inbox.${estimate ? ` The estimate shown for your choices was <strong>${R.pkr(estimate)}</strong> (cloth + stitching) — we will confirm the final price with you before stitching.` : " We will call you to confirm the cloth, measurements and price."}</p>`, path, base));
  }
  if (req.method === "GET" && path === "/articles") {
    if (!R.pageOn(s, "articles")) return redirect(res, "/");
    recordView(req, path); return html(req, res, R.articlesPage(s, db.prepare("SELECT * FROM articles ORDER BY id DESC").all(), base));
  }
  if (req.method === "GET" && path === "/search") {
    recordView(req, path);
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    const list = q ? activeProducts().filter((p) => (p.name + " " + p.category + " " + p.colour + " " + p.gender + " " + p.season).toLowerCase().includes(q)) : activeProducts();
    return html(req, res, R.searchPage(s, list, q, base));
  }
  if (req.method === "GET" && path === "/bag") return html(req, res, R.bagPage(s, base));
  if (req.method === "GET" && path === "/checkout") return html(req, res, R.checkoutPage(s, base));
  if (req.method === "GET" && path === "/wishlist") return html(req, res, R.wishlistPage(s, base));
  if (req.method === "GET" && path === "/install") return html(req, res, R.installPage(s, base));
  if (req.method === "GET" && path === "/size-guide") return html(req, res, R.sizeGuidePage(s, base));
  if (req.method === "GET" && path === "/track") {
    const code = String(url.searchParams.get("code") || "").trim().toUpperCase();
    const phoneRaw = String(url.searchParams.get("phone") || "").trim();
    let phoneNorm = phoneRaw.replace(/[\s-]/g, "");
    if (phoneNorm.startsWith("+92")) phoneNorm = "0" + phoneNorm.slice(3);
    if (phoneNorm.startsWith("92") && phoneNorm.length === 12) phoneNorm = "0" + phoneNorm.slice(2);
    // Privacy: BOTH the order code and the phone number used in the order
    // must match before anything about the order is shown.
    const order = code && phoneNorm ? db.prepare("SELECT * FROM orders WHERE code=? AND phone=?").get(code, phoneNorm) : null;
    return html(req, res, R.trackPage(s, order, code, phoneRaw, base));
  }
  if (req.method === "GET" && ["/privacy", "/terms", "/about"].includes(path)) {
    recordView(req, path);
    const key = path.slice(1) + "_text";
    const titles = { "/privacy": "Privacy Policy", "/terms": "Terms & Conditions", "/about": "About Us" };
    return html(req, res, R.simplePage(s, titles[path], R.articleBodyHtml({ title: titles[path], body: s[key] || "" }), path, base));
  }
  if (req.method === "GET" && path === "/contact") {
    recordView(req, path);
    const wa = waNumber(s.admin_whatsapp);
    const waSupport = waNumber(s.wa_support_number);
    const inner = `
      ${s.phone ? `<p><strong>Phone:</strong> ${R.esc(s.phone)}</p>` : ""}
      ${s.email ? `<p><strong>Email:</strong> ${R.esc(s.email)}</p>` : ""}
      ${s.address ? `<p><strong>Address:</strong> ${R.esc(s.address)}</p>` : ""}
      ${waSupport ? `<p><strong>Customer support (WhatsApp):</strong> <a href="https://wa.me/${waSupport}" target="_blank" rel="noopener">Chat with our support team</a> — for questions about suits, sizes and orders.</p>` : ""}
      ${wa ? `<p><strong>WhatsApp:</strong> <a href="https://wa.me/${wa}" target="_blank" rel="noopener">Chat with us on WhatsApp</a> — fastest reply for order questions.</p>` : ""}
      ${!s.phone && !s.email && !s.address && !wa ? `<p>Contact details will appear here as soon as the shop adds them in the Owner Panel.</p>` : ""}
      <p>For order questions, keep your order code ready — or use the <a href="/track">Track Order</a> page any time.</p>`;
    return html(req, res, R.simplePage(s, "Contact Us", inner, "/contact", base));
  }

  const pm = path.match(/^\/product\/([\w-]+)$/);
  if (req.method === "GET" && pm) {
    const p = db.prepare("SELECT * FROM products WHERE slug=? AND active=1").get(pm[1]);
    if (!p) return html(req, res, R.notFoundPage(s, path, base), 404);
    recordView(req, path);
    const reviews = db.prepare("SELECT * FROM reviews WHERE product_id=? ORDER BY id DESC").all(p.id);
    const related = activeProducts().filter((x) => x.id !== p.id && x.gender === p.gender).slice(0, 4);
    return html(req, res, R.productPage(s, p, reviews, related, base));
  }
  const pr = path.match(/^\/product\/([\w-]+)\/review$/);
  if (req.method === "POST" && pr) {
    const p = db.prepare("SELECT * FROM products WHERE slug=?").get(pr[1]);
    if (!p) return redirect(res, "/");
    if (!R.svcOn(s, "reviews")) return redirect(res, "/product/" + p.slug); // reviews switched off in the panel
    const rKey = (req.socket.remoteAddress || "") + "|" + p.id;
    if (Date.now() - (reviewHits.get(rKey) || 0) < 3600e3)
      return html(req, res, R.simplePage(s, "Please wait", "<p>You have already reviewed this suit recently. Thank you — please try again later.</p>", path, base), 429);
    reviewHits.set(rKey, Date.now());
    const f = await bodyParams(req);
    const rating = Math.min(5, Math.max(1, Number(f.rating) || 5));
    db.prepare("INSERT INTO reviews(product_id,name,rating,comment) VALUES(?,?,?,?)")
      .run(p.id, String(f.name || "Customer").slice(0, 60), rating, String(f.comment || "").slice(0, 500));
    const agg = db.prepare("SELECT AVG(rating) AS a, COUNT(*) AS n FROM reviews WHERE product_id=?").get(p.id);
    db.prepare("UPDATE products SET rating=?, rating_count=? WHERE id=?").run(Math.round(agg.a * 10) / 10, agg.n, p.id);
    return redirect(res, "/product/" + p.slug);
  }
  const am = path.match(/^\/articles\/([\w-]+)$/);
  if (req.method === "GET" && am) {
    if (!R.pageOn(s, "articles")) return redirect(res, "/");
    const a = db.prepare("SELECT * FROM articles WHERE slug=?").get(am[1]);
    if (!a) return html(req, res, R.notFoundPage(s, path, base), 404);
    recordView(req, path);
    const related = db.prepare("SELECT * FROM articles WHERE id!=? ORDER BY id DESC LIMIT 3").all(a.id);
    return html(req, res, R.articlePage(s, a, related, base));
  }

  // ---------- JSON API (bag / checkout / analytics) ----------
  if (req.method === "GET" && path === "/api/products")
    return json(req, res, activeProducts().map((p) => ({ id: p.id, slug: p.slug, name: p.name, price: R.effPrice(p), image: p.image, stock: p.stock, delivery: p.delivery, delivery_charge: Number(p.delivery_charge) || 0, category: p.category, colour: p.colour, gender: p.gender, season: p.season, rating: p.rating, rating_count: p.rating_count })));
  if (req.method === "POST" && path === "/api/newsletter") {
    if (!R.svcOn(s, "newsletter")) return json(req, res, { ok: false, error: "Newsletter signup is off." }, 404);
    const f = await bodyParams(req);
    const email = String(f.email || "").trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(req, res, { ok: false, error: "Please enter a valid email address." }, 400);
    db.prepare("INSERT OR IGNORE INTO subscribers(email) VALUES(?)").run(email);
    return json(req, res, { ok: true });
  }
  if (req.method === "POST" && path === "/api/search-miss") {
    const f = await bodyParams(req);
    const term = String(f.term || "").trim().toLowerCase().slice(0, 60);
    if (term.length >= 3) db.prepare("INSERT INTO search_misses(term) VALUES(?)").run(term);
    return json(req, res, { ok: true });
  }
  if (req.method === "GET" && path.startsWith("/api/discount/")) {
    const code = decodeURIComponent(path.slice("/api/discount/".length)).toUpperCase();
    const row = db.prepare("SELECT * FROM discount_codes WHERE code=? AND active=1").get(code);
    const expired = row && row.expires_at && new Date(row.expires_at).getTime() < Date.now();
    return row && !expired ? json(req, res, { ok: true, code: row.code, percent: row.percent }) : json(req, res, { ok: false }, 404);
  }
  if (req.method === "POST" && path === "/api/orders") {
    const f = await bodyParams(req);
    if (!f.customer || !f.phone || !f.address || !Array.isArray(f.items) || !f.items.length)
      return json(req, res, { ok: false, error: "Please fill your name, phone, address and add at least one suit." }, 400);
    // Pakistan mobile validation (03XXXXXXXXX; +92 normalised), server-side.
    let phoneNorm = String(f.phone).replace(/[\s-]/g, "");
    if (phoneNorm.startsWith("+92")) phoneNorm = "0" + phoneNorm.slice(3);
    if (phoneNorm.startsWith("92") && phoneNorm.length === 12) phoneNorm = "0" + phoneNorm.slice(2);
    if (!/^03\d{9}$/.test(phoneNorm))
      return json(req, res, { ok: false, error: "Please enter a valid Pakistani mobile number (03XXXXXXXXX)." }, 400);
    f.phone = phoneNorm;
    let subtotal = 0; const items = [];
    for (const it of f.items) {
      const p = productById(it.id);
      if (!p || !p.active) return json(req, res, { ok: false, error: "One item is no longer available." }, 400);
      const qty = Math.min(10, Math.max(1, Number(it.qty) || 1));
      if (p.stock < qty) return json(req, res, { ok: false, error: `${p.name} has only ${p.stock} left.` }, 400);
      const price = R.effPrice(p);
      const dCharge = p.delivery === "paid" ? Number(p.delivery_charge) || 0 : 0;
      subtotal += price * qty + dCharge;
      items.push({ id: p.id, name: p.name, size: String(it.size || "M").slice(0, 10), fit: String(it.fit || "Regular Fit").slice(0, 20), qty, price, delivery_charge: dCharge });
    }
    let discount = 0, codeUsed = "";
    if (f.discount_code) {
      const row = db.prepare("SELECT * FROM discount_codes WHERE code=? AND active=1").get(String(f.discount_code).toUpperCase());
      const expired = row && row.expires_at && new Date(row.expires_at).getTime() < Date.now();
      if (row && !expired) { discount = Math.round(subtotal * row.percent / 100); codeUsed = row.code; }
    }
    // Service toggles: a method switched OFF in Owner → Payments cannot be
    // used, even by a hand-crafted request.
    const payMethod = String(f.payment || "Cash on Delivery").slice(0, 30);
    const svcKey = { "Cash on Delivery": "cod", "Debit / Credit Card": "card", "Bank Transfer": "bank", "JazzCash": "jazzcash", "EasyPaisa": "easypaisa" }[payMethod];
    if (!svcKey || !R.svcOn(s, svcKey))
      return json(req, res, { ok: false, error: "That payment method is not available right now. Please choose another method, or contact us on WhatsApp to order." }, 400);
    if (payMethod === "Debit / Credit Card" && !R.cardGatewayOn(s))
      return json(req, res, { ok: false, error: "Card payment is not available right now. Please choose another method." }, 400);
    // Payment state: wallet TID flow only when the owner has switched the
    // method ON and saved their account number (see Owner → Payments).
    let paymentStatus = "", paymentTid = "";
    const tidFlow = (payMethod === "JazzCash" && R.jazzTidFlow(s)) || (payMethod === "EasyPaisa" && R.easyTidFlow(s));
    if (tidFlow) {
      paymentTid = String(f.tid || "").trim();
      if (!/^[A-Za-z0-9]{8,20}$/.test(paymentTid))
        return json(req, res, { ok: false, error: `Please send the payment to our ${payMethod} account shown at checkout, then enter the Transaction ID (TID) — 8 to 20 letters/numbers.` }, 400);
      paymentStatus = "Awaiting verification";
    } else if (payMethod === "Debit / Credit Card" && R.cardGatewayOn(s)) {
      paymentStatus = "Gateway pending";
    } else if (payMethod === "Cash on Delivery") {
      paymentStatus = "Pay on delivery";
    } else {
      paymentStatus = "Unpaid";
    }
    const code = "DZ-" + Date.now().toString(36).toUpperCase() + "-" + randomBytes(3).toString("hex").toUpperCase();
    db.exec("BEGIN");
    try {
      db.prepare(`INSERT INTO orders(code,customer,phone,email,address,payment,items,total,discount_code,discount_amount,notes,payment_status,payment_tid)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, String(f.customer).slice(0, 80), String(f.phone).slice(0, 30),
        String(f.email || "").slice(0, 80), String(f.address).slice(0, 300), payMethod,
        JSON.stringify(items), subtotal - discount, codeUsed, discount, String(f.notes || "").slice(0, 300), paymentStatus, paymentTid);
      for (const it of items) db.prepare("UPDATE products SET stock = stock - ? WHERE id=?").run(it.qty, it.id);
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    // WhatsApp order alerts to the main admin number AND the optional
    // second orders number (Cloud API if connected; otherwise one queued
    // alert per recipient waits on the Dashboard with its own wa.me button).
    const alertNumbers = [s.admin_whatsapp, s.wa_orders_number].filter(Boolean);
    if (alertNumbers.length) {
      const lines = items.map((i) => `${i.name} (${i.size}/${i.fit}) x${i.qty} — Rs ${(i.price * i.qty).toLocaleString("en-PK")}`).join("\n");
      const msg = `New order ${code} at ${s.store_name}\n${lines}\nTotal: Rs ${(subtotal - discount).toLocaleString("en-PK")}\nCustomer: ${String(f.customer).slice(0, 80)} — ${String(f.phone).slice(0, 30)}`;
      for (const num of alertNumbers) {
        const r = await sendWhatsApp(s, num, msg);
        db.prepare("INSERT INTO order_alerts(order_code,message,sent,number) VALUES(?,?,?,?)").run(code, msg, r.sent ? 1 : 0, num);
      }
    }
    return json(req, res, { ok: true, code, total: subtotal - discount });
  }
  const inv = path.match(/^\/order\/([^/]+)\/invoice$/);
  if (req.method === "GET" && inv) {
    const o = db.prepare("SELECT * FROM orders WHERE code=?").get(inv[1]);
    if (!o) return html(req, res, R.simplePage(s, "Bill Not Found", "<p>Please check your order code.</p>", path, base), 404);
    return html(req, res, R.invoicePage(s, o, base));
  }
  if (req.method === "GET" && path.startsWith("/order/")) {
    const o = db.prepare("SELECT * FROM orders WHERE code=?").get(path.slice(7));
    if (!o) return html(req, res, R.simplePage(s, "Order Not Found", "<p>Please check your order code.</p>", path, base), 404);
    const items = JSON.parse(o.items).map((i) => `<li>${R.esc(i.name)} (${R.esc(i.size)} / ${R.esc(i.fit)}) × ${i.qty} — ${R.pkr(i.price * i.qty)}${i.delivery_charge ? ` <span class="fine">(+ ${R.pkr(i.delivery_charge)} delivery)</span>` : ""}</li>`).join("");
    const payNote = o.payment_status === "Awaiting verification"
      ? `<p><strong>Payment:</strong> We received your Transaction ID${o.payment_tid ? ` (${R.esc(o.payment_tid)})` : ""}. Your order will be confirmed after we verify the payment in our ${R.esc(o.payment)} account — usually within a few working hours.</p>`
      : o.payment_status === "Gateway pending"
        ? `<p><strong>Payment:</strong> Your card payment is completed with our payment partner. If you have not paid yet, our team will contact you with the secure payment link.</p>`
        : "";
    return html(req, res, R.simplePage(s, "Order Confirmed ✅",
      `<p>Order code: <strong>${R.esc(o.code)}</strong></p><ul>${items}</ul>
       <p>Payment: ${R.esc(o.payment)}${o.payment_status ? ` (${R.esc(o.payment_status)})` : ""} · Total: <strong>${R.pkr(o.total)}</strong></p>
       ${payNote}
       <p><a class="btn ghost" href="/order/${R.esc(o.code)}/invoice">View / Download Your Bill</a></p>
       <p>We will call <strong>${R.esc(o.phone)}</strong> to confirm your order. Keep your order code safe — you can follow it any time on the <a href="/track?code=${R.esc(o.code)}">Track Order</a> page (you will also need this phone number).</p>`, path, base));
  }

  // ---------- payment gateway callback (server-to-server, HMAC-signed) ----------
  const cbm = path.match(/^\/payment\/callback\/([\w-]+)$/);
  if (req.method === "POST" && cbm) {
    const secret = String(s.pay_card_secret || "");
    if (!secret) return json(req, res, { ok: false, error: "No gateway configured." }, 404);
    const f = await bodyParams(req); // CSRF-exempt: authenticity is the HMAC signature
    const code = String(f.order_code || f.code || "");
    const amount = String(f.amount ?? "");
    const status = String(f.status || "");
    const sig = String(f.signature || "");
    const expected = createHmac("sha256", secret).update(`${code}:${amount}:${status}`).digest("hex");
    const a = createHash("sha256").update(sig).digest();
    const b = createHash("sha256").update(expected).digest();
    if (!sig || !timingSafeEqual(a, b)) return json(req, res, { ok: false, error: "Bad signature." }, 401);
    const o = db.prepare("SELECT * FROM orders WHERE code=?").get(code);
    if (!o) return json(req, res, { ok: false, error: "Unknown order." }, 404);
    if (Number(amount) !== Number(o.total)) return json(req, res, { ok: false, error: "Amount mismatch." }, 400);
    if (["paid", "success", "PAID", "SUCCESS", "Paid", "Success"].includes(status))
      db.prepare("UPDATE orders SET payment_status='Paid' WHERE code=?").run(code);
    return json(req, res, { ok: true });
  }

  // ---------- owner panel ----------
  if (path === "/owner/login" && req.method === "GET") return html(req, res, O.loginPage("", { defaultPw: usingDefaultPw() }));
  if (path === "/owner/login" && req.method === "POST") {
    const f = await bodyParams(req);
    const ip = req.socket.remoteAddress || "unknown";
    const fails = (loginFails.get(ip) || []).filter((t) => Date.now() - t < 10 * 60 * 1000);
    if (fails.length >= 5) return html(req, res, O.loginPage("Too many failed attempts. Please wait 10 minutes and try again.", { defaultPw: usingDefaultPw() }), 429);
    if (!passwordOk(f.password)) {
      fails.push(Date.now()); loginFails.set(ip, fails);
      return html(req, res, O.loginPage("Login failed — please check your password and try again.", { defaultPw: usingDefaultPw() }), 401);
    }
    loginFails.delete(ip);
    if (s.admin_whatsapp && s.wa_2fa !== "0") {
      // Two-factor: 6-digit code, 10-minute expiry, max 5 attempts. The
      // pending state travels in a signed cookie (code stored HMAC-hashed,
      // never plaintext), so a server restart mid-login no longer loses it.
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const pend = signValue({ stage: "2fa", exp: Date.now() + 10 * 60 * 1000, attempts: 0, codeHash: createHmac("sha256", SIGNING_SECRET).update("2fa:" + code).digest("hex") });
      const r = await sendWhatsApp(s, s.admin_whatsapp, `Your ${s.store_name} Owner Panel login code is ${code}. It expires in 10 minutes.`);
      queueCookie(res, `pending=${pend}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`);
      return html(req, res, O.verifyPage({ cloudSent: r.sent, localCode: r.sent ? "" : code, attemptsLeft: 5 }));
    }
    startSession(req, res);
    return redirect(res, "/owner");
  }
  if (path === "/owner/verify" && req.method === "POST") {
    const pend = readSigned(cookies(req).pending);
    const clearPend = () => queueCookie(res, "pending=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
    if (!pend || pend.stage !== "2fa") return redirect(res, "/owner/login");
    if (!(Number(pend.exp) > Date.now())) { clearPend(); return html(req, res, O.loginPage("That code has expired. Please log in again.", { defaultPw: usingDefaultPw() }), 401); }
    const f = await bodyParams(req);
    const attempts = (Number(pend.attempts) || 0) + 1;
    if (attempts > 5) { clearPend(); return html(req, res, O.loginPage("Too many wrong codes. Please log in again.", { defaultPw: usingDefaultPw() }), 429); }
    const givenHash = createHmac("sha256", SIGNING_SECRET).update("2fa:" + String(f.code || "").trim()).digest("hex");
    const ga = createHash("sha256").update(givenHash).digest();
    const gb = createHash("sha256").update(String(pend.codeHash || "")).digest();
    if (!timingSafeEqual(ga, gb)) {
      // Re-issue the pending cookie with the incremented attempt counter.
      // (Local mode note: the code itself is only stored hashed now, so it
      // cannot be re-shown here — it was displayed on the previous screen.)
      queueCookie(res, `pending=${signValue({ ...pend, attempts })}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`);
      return html(req, res, O.verifyPage({ error: "Wrong code — please check and try again.", cloudSent: cloudConfigured(s), localCode: "", attemptsLeft: Math.max(0, 5 - attempts) }), 401);
    }
    clearPend();
    startSession(req, res);
    return redirect(res, "/owner");
  }
  // ---------- (v9) forgot password: code to the admin WhatsApp number ----
  if (path === "/owner/forgot" && req.method === "GET")
    return html(req, res, O.forgotPage({ hasNumber: Boolean(s.admin_whatsapp) }));
  if (path === "/owner/forgot" && req.method === "POST") {
    await bodyParams(req); // CSRF-exempt (pre-auth); lockout below applies
    const ip = req.socket.remoteAddress || "unknown";
    const fails = (loginFails.get(ip) || []).filter((t) => Date.now() - t < 10 * 60 * 1000);
    if (fails.length >= 5) return html(req, res, O.forgotPage({ hasNumber: Boolean(s.admin_whatsapp), error: "Too many attempts. Please wait 10 minutes and try again." }), 429);
    if (!s.admin_whatsapp) return html(req, res, O.forgotPage({ hasNumber: false }), 400);
    fails.push(Date.now()); loginFails.set(ip, fails); // max 5 code requests per 10 min per address
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const pend = signValue({ stage: "reset", exp: Date.now() + 10 * 60 * 1000, attempts: 0, codeHash: createHmac("sha256", SIGNING_SECRET).update("2fa:" + code).digest("hex") });
    const r = await sendWhatsApp(s, s.admin_whatsapp, `Your ${s.store_name} Owner Panel password-reset code is ${code}. It expires in 10 minutes. If you did not ask for this, ignore it — your password has not changed.`);
    queueCookie(res, `pending=${pend}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`);
    return html(req, res, O.resetPage({ cloudSent: r.sent, localCode: r.sent ? "" : code, attemptsLeft: 5 }));
  }
  if (path === "/owner/reset" && req.method === "POST") {
    const pend = readSigned(cookies(req).pending);
    const clearPend = () => queueCookie(res, "pending=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
    if (!pend || pend.stage !== "reset") return redirect(res, "/owner/forgot");
    if (!(Number(pend.exp) > Date.now())) { clearPend(); return html(req, res, O.forgotPage({ hasNumber: Boolean(s.admin_whatsapp), error: "That code has expired. Please request a new one." }), 401); }
    const f = await bodyParams(req);
    const attempts = (Number(pend.attempts) || 0) + 1;
    if (attempts > 5) { clearPend(); return html(req, res, O.forgotPage({ hasNumber: Boolean(s.admin_whatsapp), error: "Too many wrong codes. Please request a new one." }), 429); }
    const givenHash = createHmac("sha256", SIGNING_SECRET).update("2fa:" + String(f.code || "").trim()).digest("hex");
    const ga = createHash("sha256").update(givenHash).digest();
    const gb = createHash("sha256").update(String(pend.codeHash || "")).digest();
    if (!timingSafeEqual(ga, gb)) {
      queueCookie(res, `pending=${signValue({ ...pend, attempts })}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`);
      return html(req, res, O.resetPage({ error: "Wrong code — please check and try again.", cloudSent: cloudConfigured(s), localCode: "", attemptsLeft: Math.max(0, 5 - attempts) }), 401);
    }
    const pw = String(f.password || ""), pw2 = String(f.password2 || "");
    if (pw.length < 8) { queueCookie(res, `pending=${signValue({ ...pend, attempts: attempts - 1 })}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`); return html(req, res, O.resetPage({ error: "Please choose a password of at least 8 characters.", cloudSent: cloudConfigured(s), localCode: "", attemptsLeft: Math.max(0, 5 - attempts) }), 400); }
    if (pw !== pw2) { queueCookie(res, `pending=${signValue({ ...pend, attempts: attempts - 1 })}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`); return html(req, res, O.resetPage({ error: "The two passwords do not match — please type them again.", cloudSent: cloudConfigured(s), localCode: "", attemptsLeft: Math.max(0, 5 - attempts) }), 400); }
    // Success: store the override hash (login checks it before the env
    // password), sign out every existing session via the epoch, and send
    // the owner back to the login page to use the new password.
    setSetting("pw_override_hash", createHash("sha256").update(pw).digest("hex"));
    setSetting("session_epoch", String(sessionEpoch() + 1));
    clearPend();
    clearOwnerCookie(res);
    return html(req, res, O.loginPage("", { defaultPw: false, note: "Your password has been changed. Please log in with your new password." }));
  }
  if (path === "/owner/logout") { clearOwnerCookie(res); return redirect(res, "/owner/login"); }
  if (path.startsWith("/owner")) {
    if (!isOwner(req)) return redirect(res, "/owner/login");
    if (req.method === "GET" && path === "/owner") {
      const n = (sql) => db.prepare(sql).get().n;
      const pendingAlerts = db.prepare("SELECT * FROM order_alerts WHERE sent=0 ORDER BY id DESC LIMIT 10").all()
        .map((a) => ({ ...a, link: waLink(a.number || s.admin_whatsapp, a.message) }));
      const days = db.prepare("SELECT day, COUNT(*) AS views FROM page_views WHERE day >= date('now','-13 days') GROUP BY day ORDER BY day").all();
      const deliveredOrders = db.prepare("SELECT * FROM orders WHERE status='Delivered'").all();
      const profit = deliveredOrders.reduce((sum, o) => sum + o.total - JSON.parse(o.items || "[]").reduce((a, i) => {
        if (i.cost != null) return a + (Number(i.cost) || 0) * i.qty; // manual orders carry their cost per line
        const p = productById(i.id); return a + (p ? Number(p.cost_price) || 0 : 0) * i.qty;
      }, 0), 0);
      const topMap = {};
      for (const o of db.prepare("SELECT items FROM orders WHERE status!='Cancelled'").all())
        for (const i of JSON.parse(o.items || "[]")) topMap[i.name] = (topMap[i.name] || 0) + i.qty;
      const top = Object.entries(topMap).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 5);
      return html(req, res, O.dashboard({
        todayViews: n("SELECT COUNT(*) n FROM page_views WHERE day = date('now')"),
        orders: n("SELECT COUNT(*) n FROM orders"),
        newOrders: n("SELECT COUNT(*) n FROM orders WHERE status='New'"),
        customNew: n("SELECT COUNT(*) n FROM custom_requests WHERE status='New'"),
        revenue: deliveredOrders.reduce((a, o) => a + o.total, 0),
        profit,
        lowStock: n("SELECT COUNT(*) n FROM products WHERE active=1 AND stock<=3"),
        lowStockList: db.prepare("SELECT id,name,stock FROM products WHERE active=1 AND stock<=3 ORDER BY stock").all(),
        returns: n("SELECT COUNT(*) n FROM orders WHERE status='Returned'"),
        missCount: n("SELECT COUNT(DISTINCT term) n FROM search_misses"),
        days, top,
        recent: db.prepare("SELECT code,customer,total,status FROM orders ORDER BY id DESC LIMIT 5").all(),
        contactSet: Boolean(s.phone || s.email), passwordChanged: !usingDefaultPw(),
        siteUrlSet: Boolean(process.env.SITE_URL), adsenseSet: Boolean(s.adsense_code),
        whatsappSet: Boolean(s.admin_whatsapp), pendingAlerts,
      }));
    }
    if (req.method === "GET" && path === "/owner/suits") return html(req, res, O.suitsPage(allProducts()));
    if (req.method === "GET" && path === "/owner/suits/new") return html(req, res, O.suitForm());
    const sm = path.match(/^\/owner\/suits\/(\d+)$/);
    if (req.method === "GET" && sm) { const p = productById(sm[1]); return p ? html(req, res, O.suitForm(p)) : redirect(res, "/owner/suits"); }
    if (req.method === "POST" && path === "/owner/suits/save") {
      const f = await bodyParams(req);
      let image = String(f.image_choice || f.image || "/images/men-suit.jpg");
      const uploaded = await saveUpload(f.__file);
      if (uploaded) image = uploaded;
      // Extra gallery photos (images 2–4): upload wins, then store-photo
      // choice, then pasted address — same pattern as the main photo.
      const extras = [];
      for (const n of [2, 3, 4]) {
        const up = f.__files && f.__files["photo" + n] ? await saveUpload(f.__files["photo" + n]) : "";
        const chosen = up || String(f["image_choice" + n] || f["image" + n] || "").trim();
        if (chosen) extras.push(chosen);
      }
      const imagesJson = JSON.stringify(extras.slice(0, 3));
      const vals = [slugify(f.name), String(f.name || "Untitled").slice(0, 120), String(f.description || ""), Number(f.price) || 0,
        Number(f.sale_price) || 0, String(f.category || "3-Piece"), String(f.colour || ""), image,
        Math.max(0, Number(f.stock) || 0), String(f.sizes || "S,M,L,XL"), f.active ? 1 : 0,
        ["Women", "Men"].includes(f.gender) ? f.gender : "Men",
        ["Winter", "Summer", "All Season"].includes(f.season) ? f.season : "All Season",
        f.delivery === "paid" ? "paid" : "free", Math.max(0, Number(f.delivery_charge) || 0), Math.max(0, Number(f.cost_price) || 0), imagesJson,
        String(f.tag || "").slice(0, 40)];
      if (f.id) db.prepare(`UPDATE products SET slug=?,name=?,description=?,price=?,sale_price=?,category=?,colour=?,image=?,stock=?,sizes=?,active=?,gender=?,season=?,delivery=?,delivery_charge=?,cost_price=?,images=?,tag=? WHERE id=?`).run(...vals, Number(f.id));
      else db.prepare(`INSERT INTO products(slug,name,description,price,sale_price,category,colour,image,stock,sizes,active,gender,season,delivery,delivery_charge,cost_price,images,tag) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...vals);
      return redirect(res, "/owner/suits?saved=1");
    }
    const sd = path.match(/^\/owner\/suits\/(\d+)\/delete$/);
    if (req.method === "POST" && sd) { db.prepare("DELETE FROM products WHERE id=?").run(Number(sd[1])); return redirect(res, "/owner/suits"); }

    // ---------- (v9) Stock: one place for every suit's stock ----------
    if (req.method === "GET" && path === "/owner/stock") return html(req, res, O.stockPage(allProducts()));
    const stm = path.match(/^\/owner\/stock\/(\d+)$/);
    if (req.method === "POST" && stm) {
      const f = await bodyParams(req);
      const p = productById(stm[1]);
      if (p) {
        const next = f.delta !== undefined && f.delta !== ""
          ? Math.max(0, (Number(p.stock) || 0) + (Number(f.delta) || 0))
          : Math.max(0, Number(f.stock) || 0);
        db.prepare("UPDATE products SET stock=? WHERE id=?").run(next, p.id);
      }
      return redirect(res, "/owner/stock?saved=1");
    }

    if (req.method === "GET" && path === "/owner/designs") return html(req, res, O.designsAdminPage(db.prepare("SELECT * FROM ready_designs ORDER BY id").all()));
    if (req.method === "GET" && path === "/owner/designs/new") return html(req, res, O.designForm());
    const dm = path.match(/^\/owner\/designs\/(\d+)$/);
    if (req.method === "GET" && dm) { const d = db.prepare("SELECT * FROM ready_designs WHERE id=?").get(Number(dm[1])); return d ? html(req, res, O.designForm(d)) : redirect(res, "/owner/designs"); }
    if (req.method === "POST" && path === "/owner/designs/save") {
      const f = await bodyParams(req);
      let image = String(f.image_choice || f.image || "/images/designer-design.webp");
      const uploaded = await saveUpload(f.__file);
      if (uploaded) image = uploaded;
      // (v9) Photos 2 and 3 — same upload / store-photo / URL pattern as suits.
      const extras = [];
      for (const n of [2, 3]) {
        const up = f.__files && f.__files["photo" + n] ? await saveUpload(f.__files["photo" + n]) : "";
        const chosen = up || String(f["image_choice" + n] || f["image" + n] || "").trim();
        if (chosen) extras.push(chosen);
      }
      const imagesJson = JSON.stringify(extras.slice(0, 2));
      if (f.id) db.prepare("UPDATE ready_designs SET name=?,price=?,image=?,description=?,active=?,images=? WHERE id=?")
        .run(String(f.name || "Design").slice(0, 120), Number(f.price) || 0, image, String(f.description || ""), f.active ? 1 : 0, imagesJson, Number(f.id));
      else db.prepare("INSERT INTO ready_designs(name,price,image,description,active,images) VALUES(?,?,?,?,?,?)")
        .run(String(f.name || "Design").slice(0, 120), Number(f.price) || 0, image, String(f.description || ""), f.active ? 1 : 0, imagesJson);
      return redirect(res, "/owner/designs?saved=1");
    }
    const dd = path.match(/^\/owner\/designs\/(\d+)\/delete$/);
    if (req.method === "POST" && dd) { db.prepare("DELETE FROM ready_designs WHERE id=?").run(Number(dd[1])); return redirect(res, "/owner/designs"); }

    if (req.method === "GET" && path === "/owner/orders") return html(req, res, O.ordersPage(db.prepare("SELECT * FROM orders ORDER BY id DESC").all()));
    if (req.method === "GET" && path === "/owner/orders/new") return html(req, res, O.manualOrderPage(allProducts()));
    if (req.method === "POST" && path === "/owner/orders/manual") {
      const f = await bodyParams(req);
      const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
      const pIds = arr(f.p_id), pSizes = arr(f.p_size), pQtys = arr(f.p_qty);
      const tNames = arr(f.t_name), tPrices = arr(f.t_price), tCosts = arr(f.t_cost), tQtys = arr(f.t_qty);
      const items = []; const need = new Map();
      for (let i = 0; i < pIds.length; i++) {
        const pid = Number(pIds[i]) || 0;
        if (!pid) continue;
        const p = productById(pid);
        if (!p) continue;
        const qty = Math.min(50, Math.max(1, Number(pQtys[i]) || 1));
        need.set(pid, (need.get(pid) || 0) + qty);
        items.push({ id: p.id, name: p.name, size: String(pSizes[i] || "M").slice(0, 10), fit: "Regular Fit", qty, price: R.effPrice(p), cost: Number(p.cost_price) || 0, delivery_charge: 0 });
      }
      for (const [pid, q] of need) {
        const p = productById(pid);
        if (p.stock < q) return html(req, res, O.manualOrderPage(allProducts(), `${p.name} has only ${p.stock} in stock — reduce the quantity.`), 400);
      }
      for (let i = 0; i < tNames.length; i++) {
        const nm = String(tNames[i] || "").trim();
        if (!nm) continue;
        items.push({ id: 0, name: nm.slice(0, 80), size: "—", fit: "Custom", qty: Math.min(50, Math.max(1, Number(tQtys[i]) || 1)), price: Math.max(0, Number(tPrices[i]) || 0), cost: Math.max(0, Number(tCosts[i]) || 0), delivery_charge: 0 });
      }
      if (!items.length) return html(req, res, O.manualOrderPage(allProducts(), "Add at least one suit or custom item."), 400);
      if (!String(f.customer || "").trim()) return html(req, res, O.manualOrderPage(allProducts(), "Customer name is required."), 400);
      const dCharge = Math.max(0, Number(f.delivery_charge) || 0);
      const disc = Math.max(0, Number(f.discount) || 0);
      const total = Math.max(0, items.reduce((a, i) => a + i.price * i.qty, 0) + dCharge - disc);
      const code = "DC-M" + Date.now().toString(36).toUpperCase() + "-" + randomBytes(3).toString("hex").toUpperCase();
      db.exec("BEGIN");
      try {
        db.prepare(`INSERT INTO orders(code,customer,phone,email,address,payment,items,total,discount_code,discount_amount,notes,source,payment_status,delivery_charge,amount_received)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, String(f.customer).slice(0, 80), String(f.phone || "").replace(/[^\d+]/g, "").slice(0, 30),
          "", String(f.address || "").slice(0, 300), String(f.payment || "Cash").slice(0, 30),
          JSON.stringify(items), total, "", disc, String(f.notes || "").slice(0, 300), "offline",
          f.payment_status === "Unpaid" ? "Unpaid" : "Paid", dCharge, f.payment_status === "Unpaid" ? 0 : total);
        for (const [pid, q] of need) db.prepare("UPDATE products SET stock = stock - ? WHERE id=?").run(q, pid);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return redirect(res, "/owner/orders?saved=1");
    }
    const os = path.match(/^\/owner\/orders\/(\d+)\/status$/);
    if (req.method === "POST" && os) {
      const f = await bodyParams(req);
      // (v9) The status form carries the courier amount the owner paid.
      // It is stored with the order; if the order is later Returned, the
      // amount shows in Accounts as "Delivery loss on returns".
      const dc = Math.max(0, Number(f.delivery_cost) || 0);
      db.prepare("UPDATE orders SET status=?, delivery_cost=? WHERE id=?").run(String(f.status), dc, Number(os[1]));
      return redirect(res, "/owner/orders");
    }
    const op = path.match(/^\/owner\/orders\/(\d+)\/paid$/);
    if (req.method === "POST" && op) {
      const f = await bodyParams(req);
      const o = db.prepare("SELECT * FROM orders WHERE id=?").get(Number(op[1]));
      if (o) {
        // (v9) Paid is reversible: a misclick can be undone. Marking Paid
        // records the full total as received; marking Unpaid clears it —
        // Accounts and the cash book follow the current state.
        if (f.mark === "unpaid") db.prepare("UPDATE orders SET payment_status='Unpaid', amount_received=0 WHERE id=?").run(o.id);
        else db.prepare("UPDATE orders SET payment_status='Paid', amount_received=? WHERE id=?").run(Math.max(Number(o.amount_received) || 0, Number(o.total) || 0), o.id);
      }
      return redirect(res, "/owner/orders?saved=1");
    }
    const orc = path.match(/^\/owner\/orders\/(\d+)\/received$/);
    if (req.method === "POST" && orc) {
      const f = await bodyParams(req);
      const o = db.prepare("SELECT * FROM orders WHERE id=?").get(Number(orc[1]));
      if (o) {
        // (v9) Advance / partial payments: add what was received; reaching
        // the full total marks the order Paid, part-way is "Partially paid".
        const add = Math.max(0, Number(f.amount) || 0);
        const received = Math.min(Number(o.total) || 0, (Number(o.amount_received) || 0) + add);
        const status = received >= (Number(o.total) || 0) && Number(o.total) > 0 ? "Paid" : received > 0 ? "Partially paid" : o.payment_status;
        db.prepare("UPDATE orders SET amount_received=?, payment_status=? WHERE id=?").run(received, status, o.id);
      }
      return redirect(res, "/owner/orders?saved=1");
    }
    if (req.method === "GET" && path === "/owner/payments") return html(req, res, O.paymentsPage(s));
    if (req.method === "POST" && path === "/owner/payments") {
      const f = await bodyParams(req);
      setSetting("pay_jazzcash_enabled", f.pay_jazzcash_enabled ? "1" : "0");
      setSetting("pay_jazzcash_title", String(f.pay_jazzcash_title || "").slice(0, 60));
      setSetting("pay_jazzcash_number", String(f.pay_jazzcash_number || "").replace(/[^\d+]/g, "").slice(0, 20));
      setSetting("pay_easypaisa_enabled", f.pay_easypaisa_enabled ? "1" : "0");
      setSetting("pay_easypaisa_title", String(f.pay_easypaisa_title || "").slice(0, 60));
      setSetting("pay_easypaisa_number", String(f.pay_easypaisa_number || "").replace(/[^\d+]/g, "").slice(0, 20));
      setSetting("pay_card_provider", String(f.pay_card_provider || "").slice(0, 40));
      setSetting("pay_card_merchant_id", String(f.pay_card_merchant_id || "").slice(0, 80));
      setSetting("pay_card_api_key", String(f.pay_card_api_key || "").slice(0, 120));
      setSetting("pay_card_secret", String(f.pay_card_secret || "").slice(0, 120));
      for (const k of ["cod", "card", "bank", "jazzcash", "easypaisa"]) setSetting("svc_" + k, f["svc_" + k] ? "1" : "0");
      return redirect(res, "/owner/payments?saved=1");
    }
    if (req.method === "GET" && path === "/owner/inbox") {
      const list = db.prepare(`SELECT c.*, d.name AS design_name FROM custom_requests c LEFT JOIN ready_designs d ON d.id = c.design_id ORDER BY c.id DESC`).all();
      return html(req, res, O.inboxPage(list));
    }
    const is2 = path.match(/^\/owner\/inbox\/(\d+)\/status$/);
    if (req.method === "POST" && is2) { const f = await bodyParams(req); db.prepare("UPDATE custom_requests SET status=? WHERE id=?").run(String(f.status), Number(is2[1])); return redirect(res, "/owner/inbox"); }

    // ---------- (v9) Accounts: summary, khata, cash book, exports -------
    const costOfOrders = (orders) => orders.reduce((sum, o) => sum + JSON.parse(o.items || "[]").reduce((a, i) => {
      if (i.cost != null) return a + (Number(i.cost) || 0) * i.qty; // manual orders carry their cost per line
      const p = productById(i.id); return a + (p ? Number(p.cost_price) || 0 : 0) * i.qty;
    }, 0), 0);
    const khataBalance = (personId) => {
      const r = db.prepare("SELECT COALESCE(SUM(CASE WHEN kind='given' THEN amount ELSE -amount END),0) AS bal FROM khata_entries WHERE person_id=?").get(personId);
      return Number(r.bal) || 0; // Given − Received; positive = to receive
    };
    const allPersons = () => db.prepare("SELECT * FROM persons ORDER BY name").all()
      .map((p) => ({ ...p, balance: khataBalance(p.id) }));
    const expenseCategories = () => listSetting(s, "expense_categories", DEFAULT_EXPENSE_CATEGORIES);
    if (req.method === "GET" && path === "/owner/accounts/export.csv") {
      const month = String(url.searchParams.get("month") || "");
      const like = month ? month + "%" : "%";
      const rows = [["Darzi & Co. — Accounts Register", month ? "Month: " + month : "All time", "", ""]];
      const push = (a, b, c, d) => rows.push([a, b, c, d]);
      push("", "", "", "");
      push("Section", "Detail", "Amount (Rs)", "Date");
      const deliveredX = db.prepare("SELECT * FROM orders WHERE status='Delivered' AND created_at LIKE ? ORDER BY created_at").all(like);
      for (const o of deliveredX) push("Delivered order", o.code, o.total, String(o.created_at).slice(0, 10));
      push("Total revenue (delivered)", "", deliveredX.reduce((a, o) => a + o.total, 0), "");
      const returnedX = db.prepare("SELECT * FROM orders WHERE status='Returned' AND created_at LIKE ? ORDER BY created_at").all(like);
      for (const o of returnedX) { push("Returned order", o.code, o.total, String(o.created_at).slice(0, 10)); push("Delivery loss on return", o.code, Number(o.delivery_cost) || 0, String(o.created_at).slice(0, 10)); }
      push("Total delivery loss on returns", "", returnedX.reduce((a, o) => a + (Number(o.delivery_cost) || 0), 0), "");
      for (const e of db.prepare("SELECT * FROM expenses WHERE created_at LIKE ? ORDER BY created_at").all(like))
        push("Expense — " + (e.category || "Other"), e.label, e.amount, String(e.created_at).slice(0, 10));
      const catTotals = {};
      for (const e of db.prepare("SELECT * FROM expenses WHERE created_at LIKE ?").all(like)) catTotals[e.category || "Other"] = (catTotals[e.category || "Other"] || 0) + e.amount;
      for (const [c, t] of Object.entries(catTotals)) push("Expenses total — " + c, "", t, "");
      for (const p of allPersons()) push("Khata balance — " + p.name + " (" + p.type + ")", p.balance >= 0 ? "To receive" : "To pay", Math.abs(p.balance), "");
      const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
      res.writeHead(200, { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=darzi-accounts.csv", ...SEC_HEADERS });
      res.end(csv); return;
    }
    if (req.method === "GET" && path === "/owner/accounts/cashbook") {
      // Cash in: order payments received (by order date) + khata Received.
      // Cash out: expenses + khata Given. Last 30 days with activity.
      const inRows = db.prepare(`SELECT date(created_at) AS day, COALESCE(SUM(amount_received),0) AS amt FROM orders WHERE amount_received>0 AND status!='Cancelled' GROUP BY day`).all();
      const inK = db.prepare(`SELECT entry_date AS day, COALESCE(SUM(amount),0) AS amt FROM khata_entries WHERE kind='received' GROUP BY day`).all();
      const outE = db.prepare(`SELECT date(created_at) AS day, COALESCE(SUM(amount),0) AS amt FROM expenses GROUP BY day`).all();
      const outK = db.prepare(`SELECT entry_date AS day, COALESCE(SUM(amount),0) AS amt FROM khata_entries WHERE kind='given' GROUP BY day`).all();
      const byDay = new Map();
      const add = (rows, key) => { for (const r of rows) { const d = byDay.get(r.day) || { day: r.day, in: 0, out: 0 }; d[key] += Number(r.amt) || 0; byDay.set(r.day, d); } };
      add(inRows, "in"); add(inK, "in"); add(outE, "out"); add(outK, "out");
      let bal = 0;
      const days = [...byDay.values()].sort((a, b) => a.day < b.day ? -1 : 1).slice(-30)
        .map((d) => { bal += d.in - d.out; return { ...d, balance: bal }; });
      return html(req, res, O.cashbookPage(days));
    }
    if (req.method === "GET" && path === "/owner/accounts") {
      const month = String(url.searchParams.get("month") || "");
      const like = month ? month + "%" : "%";
      const delivered = db.prepare("SELECT * FROM orders WHERE status='Delivered' AND created_at LIKE ?").all(like);
      const returned = db.prepare("SELECT * FROM orders WHERE status='Returned' AND created_at LIKE ?").all(like);
      const expenses = db.prepare("SELECT * FROM expenses WHERE created_at LIKE ? ORDER BY id DESC").all(like);
      const expensesTotal = expenses.reduce((a, e) => a + e.amount, 0);
      const revenue = delivered.reduce((a, o) => a + o.total, 0);
      const cost = costOfOrders(delivered);
      const returnsLoss = returned.reduce((a, o) => a + o.total, 0);
      const deliveryLoss = returned.reduce((a, o) => a + (Number(o.delivery_cost) || 0), 0);
      const grossProfit = revenue - cost;
      const byCat = new Map();
      for (const e of expenses) byCat.set(e.category || "Other", (byCat.get(e.category || "Other") || 0) + e.amount);
      const perSuitMap = {};
      for (const o of delivered) for (const i of JSON.parse(o.items || "[]")) {
        const lineCost = i.cost != null ? Number(i.cost) || 0 : (productById(i.id) ? Number(productById(i.id).cost_price) || 0 : 0);
        const cur = perSuitMap[i.name] || { name: i.name, qty: 0, revenue: 0, cost: 0 };
        cur.qty += i.qty; cur.revenue += i.price * i.qty; cur.cost += lineCost * i.qty;
        perSuitMap[i.name] = cur;
      }
      const perSuit = Object.values(perSuitMap).map((p) => ({ ...p, profit: p.revenue - p.cost })).sort((a, b) => b.profit - a.profit);
      const monthStats = (ym) => {
        const d = db.prepare("SELECT * FROM orders WHERE created_at LIKE ?").all(ym + "%");
        const del = d.filter((o) => o.status === "Delivered");
        return { orders: d.filter((o) => o.status !== "Cancelled").length, revenue: del.reduce((a, o) => a + o.total, 0), profit: del.reduce((a, o) => a + o.total, 0) - costOfOrders(del) };
      };
      const nowD = new Date();
      const ymOf = (dt) => dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
      const compare = { thisMonth: monthStats(ymOf(nowD)), lastMonth: monthStats(ymOf(new Date(nowD.getFullYear(), nowD.getMonth() - 1, 1))) };
      const persons = allPersons();
      return html(req, res, O.accountsPage({
        deliveredCount: delivered.length, returnedCount: returned.length, revenue,
        costOfDelivered: cost, grossProfit, returnsLoss, deliveryLoss, expensesTotal,
        netProfit: grossProfit - expensesTotal - deliveryLoss, expenses, month,
        byCategory: [...byCat.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total),
        categories: expenseCategories(), perSuit, compare, khata: persons,
        toReceive: persons.reduce((a, p) => a + Math.max(0, p.balance), 0),
        toPay: persons.reduce((a, p) => a + Math.max(0, -p.balance), 0),
        today: new Date().toISOString().slice(0, 10),
      }));
    }
    if (req.method === "POST" && path === "/owner/accounts/expenses") {
      const f = await bodyParams(req);
      const cats = expenseCategories();
      const cat = cats.includes(String(f.category)) ? String(f.category) : "Other";
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.date || "")) ? String(f.date) : new Date().toISOString().slice(0, 10);
      db.prepare("INSERT INTO expenses(label,amount,category,created_at) VALUES(?,?,?,?)")
        .run(String(f.label || "Expense").slice(0, 80), Math.max(0, Number(f.amount) || 0), cat, date + " 12:00:00");
      return redirect(res, "/owner/accounts");
    }
    if (req.method === "POST" && path === "/owner/accounts/categories") {
      const f = await bodyParams(req);
      const cats = expenseCategories();
      const name = String(f.category || "").trim().slice(0, 40);
      if (name && !cats.includes(name)) { cats.push(name); setSetting("expense_categories", JSON.stringify(cats)); }
      return redirect(res, "/owner/accounts?saved=1");
    }
    const ee = path.match(/^\/owner\/accounts\/expenses\/(\d+)\/edit$/);
    if (req.method === "GET" && ee) {
      const e = db.prepare("SELECT * FROM expenses WHERE id=?").get(Number(ee[1]));
      return e ? html(req, res, O.expenseForm(e, expenseCategories())) : redirect(res, "/owner/accounts");
    }
    if (req.method === "POST" && ee) {
      const f = await bodyParams(req);
      const cats = expenseCategories();
      const cat = cats.includes(String(f.category)) ? String(f.category) : "Other";
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.date || "")) ? String(f.date) : null;
      if (date) db.prepare("UPDATE expenses SET label=?,amount=?,category=?,created_at=? WHERE id=?")
        .run(String(f.label || "Expense").slice(0, 80), Math.max(0, Number(f.amount) || 0), cat, date + " 12:00:00", Number(ee[1]));
      else db.prepare("UPDATE expenses SET label=?,amount=?,category=? WHERE id=?")
        .run(String(f.label || "Expense").slice(0, 80), Math.max(0, Number(f.amount) || 0), cat, Number(ee[1]));
      return redirect(res, "/owner/accounts?saved=1");
    }
    const ed = path.match(/^\/owner\/accounts\/expenses\/(\d+)\/delete$/);
    if (req.method === "POST" && ed) { db.prepare("DELETE FROM expenses WHERE id=?").run(Number(ed[1])); return redirect(res, "/owner/accounts"); }
    // ----- Khata (individual ledgers) -----
    if (req.method === "POST" && path === "/owner/khata") {
      const f = await bodyParams(req);
      const name = String(f.name || "").trim().slice(0, 80);
      if (name) db.prepare("INSERT INTO persons(name,type,phone) VALUES(?,?,?)")
        .run(name, ["Worker", "Supplier", "Customer", "Owner", "Other"].includes(String(f.type)) ? String(f.type) : "Other", String(f.phone || "").replace(/[^\d+]/g, "").slice(0, 30));
      return redirect(res, "/owner/accounts?saved=1");
    }
    const kp = path.match(/^\/owner\/khata\/(\d+)$/);
    if (req.method === "GET" && kp) {
      const person = db.prepare("SELECT * FROM persons WHERE id=?").get(Number(kp[1]));
      if (!person) return redirect(res, "/owner/accounts");
      const entries = db.prepare("SELECT * FROM khata_entries WHERE person_id=? ORDER BY entry_date, id").all(person.id);
      let bal = 0;
      for (const e of entries) { bal += e.kind === "given" ? e.amount : -e.amount; e.runBal = bal; }
      return html(req, res, O.khataSheet(person, entries, bal));
    }
    const ka = path.match(/^\/owner\/khata\/(\d+)\/entries$/);
    if (req.method === "POST" && ka) {
      const f = await bodyParams(req);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.date || "")) ? String(f.date) : new Date().toISOString().slice(0, 10);
      db.prepare("INSERT INTO khata_entries(person_id,entry_date,kind,amount,note,category) VALUES(?,?,?,?,?,?)")
        .run(Number(ka[1]), date, f.kind === "received" ? "received" : "given", Math.max(0, Number(f.amount) || 0), String(f.note || "").slice(0, 120), String(f.category || "").slice(0, 40));
      return redirect(res, "/owner/khata/" + ka[1] + "?saved=1");
    }
    const ke = path.match(/^\/owner\/khata\/entries\/(\d+)\/edit$/);
    if (req.method === "GET" && ke) {
      const e = db.prepare("SELECT * FROM khata_entries WHERE id=?").get(Number(ke[1]));
      if (!e) return redirect(res, "/owner/accounts");
      const person = db.prepare("SELECT * FROM persons WHERE id=?").get(e.person_id);
      return html(req, res, O.khataEntryForm(person, e));
    }
    if (req.method === "POST" && ke) {
      const f = await bodyParams(req);
      const e = db.prepare("SELECT * FROM khata_entries WHERE id=?").get(Number(ke[1]));
      if (e) {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.date || "")) ? String(f.date) : e.entry_date;
        db.prepare("UPDATE khata_entries SET entry_date=?,kind=?,amount=?,note=?,category=? WHERE id=?")
          .run(date, f.kind === "received" ? "received" : "given", Math.max(0, Number(f.amount) || 0), String(f.note || "").slice(0, 120), String(f.category || "").slice(0, 40), e.id);
        return redirect(res, "/owner/khata/" + e.person_id + "?saved=1");
      }
      return redirect(res, "/owner/accounts");
    }
    const kd = path.match(/^\/owner\/khata\/entries\/(\d+)\/delete$/);
    if (req.method === "POST" && kd) {
      const e = db.prepare("SELECT * FROM khata_entries WHERE id=?").get(Number(kd[1]));
      db.prepare("DELETE FROM khata_entries WHERE id=?").run(Number(kd[1]));
      return redirect(res, "/owner/khata/" + (e ? e.person_id : ""));
    }
    const kpd = path.match(/^\/owner\/khata\/(\d+)\/delete$/);
    if (req.method === "POST" && kpd) {
      db.prepare("DELETE FROM khata_entries WHERE person_id=?").run(Number(kpd[1]));
      db.prepare("DELETE FROM persons WHERE id=?").run(Number(kpd[1]));
      return redirect(res, "/owner/accounts?saved=1");
    }

    if (req.method === "GET" && path === "/owner/analytics/export.csv") {
      const range = ["7", "30", "90"].includes(url.searchParams.get("range")) ? url.searchParams.get("range") : "30";
      const days = db.prepare("SELECT day, COUNT(*) AS views FROM page_views WHERE day >= date('now', ?) GROUP BY day ORDER BY day").all(`-${Number(range) - 1} days`);
      const csv = "Day,Views\n" + days.map((d) => `${d.day},${d.views}`).join("\n");
      res.writeHead(200, { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=darzi-analytics.csv", ...SEC_HEADERS });
      res.end(csv); return;
    }
    if (req.method === "GET" && path === "/owner/analytics") {
      const range = ["7", "30", "90"].includes(url.searchParams.get("range")) ? url.searchParams.get("range") : "30";
      const since = `-${Number(range) - 1} days`;
      const days = db.prepare("SELECT day, COUNT(*) AS views FROM page_views WHERE day >= date('now', ?) GROUP BY day ORDER BY day").all(since);
      const totalViews = days.reduce((a, d) => a + d.views, 0);
      const totalOrders = db.prepare("SELECT COUNT(*) n FROM orders").get().n;
      const mobile = db.prepare("SELECT COUNT(*) n FROM page_views WHERE day >= date('now', ?) AND ua='mobile'").get(since).n;
      const revenue = db.prepare("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status='Delivered' AND created_at >= date('now', ?)").get(since).n;
      const topMap = {};
      for (const o of db.prepare("SELECT items FROM orders WHERE status!='Cancelled'").all())
        for (const i of JSON.parse(o.items || "[]")) topMap[i.name] = (topMap[i.name] || 0) + i.qty;
      const top = Object.entries(topMap).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 8);
      // (v9) Returns + product page views for the new rankings.
      const retMap = {};
      for (const o of db.prepare("SELECT items FROM orders WHERE status='Returned'").all())
        for (const i of JSON.parse(o.items || "[]")) retMap[i.name] = (retMap[i.name] || 0) + i.qty;
      const returnedTop = Object.entries(retMap).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 5);
      const slugToName = new Map(allProducts().map((p) => [p.slug, p.name]));
      const viewMap = {};
      for (const v of db.prepare("SELECT path FROM page_views WHERE path LIKE '/product/%'").all()) {
        const nm = slugToName.get(v.path.slice("/product/".length));
        if (nm) viewMap[nm] = (viewMap[nm] || 0) + 1;
      }
      const mostViewed = Object.entries(viewMap).map(([name, views]) => ({ name, views })).sort((a, b) => b.views - a.views).slice(0, 5);
      const misses = db.prepare("SELECT term, COUNT(*) AS n FROM search_misses GROUP BY term ORDER BY n DESC LIMIT 15").all();
      return html(req, res, O.analyticsPage({ days, totalViews, totalOrders, conversion: totalViews ? Math.round(totalOrders / totalViews * 1000) / 10 : 0, top, misses, range, revenue, mobilePct: totalViews ? Math.round(mobile / totalViews * 100) : 0, bestSeller: top[0] || null, mostReturned: returnedTop[0] || null, returnedTop, mostViewed }));
    }

    if (req.method === "GET" && path === "/owner/codes") {
      const codes = db.prepare("SELECT * FROM discount_codes").all().map((c) => ({
        ...c, used: db.prepare("SELECT COUNT(*) n FROM orders WHERE discount_code=?").get(c.code).n,
      }));
      return html(req, res, O.codesPage(codes));
    }
    if (req.method === "POST" && path === "/owner/codes") {
      const f = await bodyParams(req);
      db.prepare("INSERT OR REPLACE INTO discount_codes(code,percent,active,expires_at) VALUES(?,?,1,?)")
        .run(String(f.code || "").toUpperCase().slice(0, 20), Math.min(90, Math.max(1, Number(f.percent) || 0)), String(f.expires_at || "").slice(0, 10));
      return redirect(res, "/owner/codes?saved=1");
    }
    const cd = path.match(/^\/owner\/codes\/([\w-]+)\/delete$/);
    if (req.method === "POST" && cd) { db.prepare("DELETE FROM discount_codes WHERE code=?").run(cd[1]); return redirect(res, "/owner/codes"); }
    if (req.method === "GET" && path === "/owner/articles") return html(req, res, O.articlesAdminPage(db.prepare("SELECT * FROM articles ORDER BY id DESC").all()));
    if (req.method === "GET" && path === "/owner/articles/new") return html(req, res, O.articleForm());
    const ae = path.match(/^\/owner\/articles\/(\d+)$/);
    if (req.method === "GET" && ae) { const a = db.prepare("SELECT * FROM articles WHERE id=?").get(Number(ae[1])); return a ? html(req, res, O.articleForm(a)) : redirect(res, "/owner/articles"); }
    if (req.method === "POST" && path === "/owner/articles/save") {
      const f = await bodyParams(req);
      if (f.id) db.prepare("UPDATE articles SET slug=?,title=?,excerpt=?,body=? WHERE id=?").run(slugify(f.title), String(f.title), String(f.excerpt || ""), String(f.body || ""), Number(f.id));
      else db.prepare("INSERT INTO articles(slug,title,excerpt,body) VALUES(?,?,?,?)").run(slugify(f.title), String(f.title), String(f.excerpt || ""), String(f.body || ""));
      return redirect(res, "/owner/articles?saved=1");
    }
    const ad = path.match(/^\/owner\/articles\/(\d+)\/delete$/);
    if (req.method === "POST" && ad) { db.prepare("DELETE FROM articles WHERE id=?").run(Number(ad[1])); return redirect(res, "/owner/articles"); }
    if (req.method === "GET" && path === "/owner/design") return html(req, res, O.designPage(s));
    if (req.method === "POST" && path === "/owner/design") {
      const f = await bodyParams(req);
      for (const k of ["store_name", "tagline", "announcement", "primary_colour", "accent_colour", "hero_title", "hero_text", "phone", "email", "address", "seo_title", "seo_description", "adsense_code", "sale_ends", "privacy_text", "terms_text", "about_text"])
        if (k in f) setSetting(k, f[k]);
      for (const k of ["women", "men", "trousers", "shirts", "designer", "custom", "articles"]) setSetting("page_" + k, f["page_" + k] ? "1" : "0");
      for (const k of ["wa_float", "newsletter", "reviews", "custom", "ready_order"]) setSetting("svc_" + k, f["svc_" + k] ? "1" : "0");
      return redirect(res, "/owner/design?saved=1");
    }
    // ---------- (v9) Custom Studio: qualities, cloth catalogue, options --
    const studioData = () => ({
      qualities: listSetting(s, "custom_qualities", DEFAULT_QUALITIES),
      catalogue: listSetting(s, "cloth_catalogue", DEFAULT_CLOTH_CATALOGUE),
      designOptions: objSetting(s, "design_options", DEFAULT_DESIGN_OPTIONS),
    });
    if (req.method === "GET" && path === "/owner/studio") return html(req, res, O.studioPage(studioData()));
    if (req.method === "POST" && path === "/owner/studio/qualities") {
      const f = await bodyParams(req);
      const list = studioData().qualities;
      const name = String(f.name || "").trim().slice(0, 60);
      if (name) { list.push({ id: "q" + Date.now().toString(36), name, price: Math.max(0, Number(f.price) || 0) }); setSetting("custom_qualities", JSON.stringify(list)); }
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "POST" && path === "/owner/studio/qualities/save") {
      const f = await bodyParams(req);
      const list = studioData().qualities.map((q) => q.id === String(f.id) ? { ...q, name: String(f.name || q.name).trim().slice(0, 60) || q.name, price: Math.max(0, Number(f.price) || 0) } : q);
      setSetting("custom_qualities", JSON.stringify(list));
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "POST" && path === "/owner/studio/qualities/delete") {
      const f = await bodyParams(req);
      setSetting("custom_qualities", JSON.stringify(studioData().qualities.filter((q) => q.id !== String(f.id))));
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "POST" && path === "/owner/studio/cloth") {
      const f = await bodyParams(req);
      const list = studioData().catalogue;
      const name = String(f.name || "").trim().slice(0, 60);
      const colour = /^#[0-9a-fA-F]{6}$/.test(String(f.colour || "")) ? String(f.colour) : "#888888";
      if (name) { list.push({ id: "c" + Date.now().toString(36), name, colour_name: String(f.colour_name || "").trim().slice(0, 40), colour, amount: Math.max(0, Number(f.amount) || 0) }); setSetting("cloth_catalogue", JSON.stringify(list)); }
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "POST" && path === "/owner/studio/cloth/save") {
      const f = await bodyParams(req);
      const hexTxt = String(f.colour_hex || "").trim();
      const colour = /^#[0-9a-fA-F]{6}$/.test(hexTxt) ? hexTxt : (/^#[0-9a-fA-F]{6}$/.test(String(f.colour || "")) ? String(f.colour) : null);
      const list = studioData().catalogue.map((c) => c.id === String(f.id) ? { ...c, name: String(f.name || c.name).trim().slice(0, 60) || c.name, colour_name: String(f.colour_name || "").trim().slice(0, 40), colour: colour || c.colour, amount: Math.max(0, Number(f.amount) || 0) } : c);
      setSetting("cloth_catalogue", JSON.stringify(list));
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "POST" && path === "/owner/studio/cloth/delete") {
      const f = await bodyParams(req);
      setSetting("cloth_catalogue", JSON.stringify(studioData().catalogue.filter((c) => c.id !== String(f.id))));
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "POST" && path === "/owner/studio/options") {
      const f = await bodyParams(req);
      const out = {};
      for (const group of Object.keys(studioData().designOptions)) {
        const lines = String(f["group_" + group] || "").split("\n").map((x) => x.trim().slice(0, 60)).filter(Boolean);
        out[group] = lines.length ? lines : studioData().designOptions[group];
      }
      setSetting("design_options", JSON.stringify(out));
      return redirect(res, "/owner/studio?saved=1");
    }
    if (req.method === "GET" && path === "/owner/whatsapp") {
      const lockouts = [...loginFails.entries()].filter(([, ts]) => ts.filter((t) => Date.now() - t < 10 * 60 * 1000).length >= 5).map(([ip]) => ip);
      return html(req, res, O.whatsappPage(s, { cloudOn: cloudConfigured(s), lockouts, testNote: url.searchParams.get("test") || "" }));
    }
    if (req.method === "POST" && path === "/owner/whatsapp") {
      const f = await bodyParams(req);
      if (f.security_only) {
        setSetting("wa_2fa", f.wa_2fa ? "1" : "0");
        return redirect(res, "/owner/whatsapp?saved=1");
      }
      const num = (v) => String(v || "").replace(/[^\d+]/g, "").slice(0, 20);
      setSetting("admin_whatsapp", num(f.admin_whatsapp));
      setSetting("wa_orders_number", num(f.wa_orders_number));
      setSetting("wa_support_number", num(f.wa_support_number));
      setSetting("wa_cloud_phone_id", String(f.wa_cloud_phone_id || "").trim().slice(0, 40));
      setSetting("wa_cloud_token", String(f.wa_cloud_token || "").trim().slice(0, 300));
      return redirect(res, "/owner/whatsapp?saved=1");
    }
    if (req.method === "POST" && path === "/owner/whatsapp/test") {
      await bodyParams(req); // CSRF check (form carries the token)
      if (!cloudConfigured(s))
        return redirect(res, "/owner/whatsapp?test=" + encodeURIComponent("Not sent: automatic WhatsApp is not connected yet. Paste your Meta Phone Number ID and Access Token in the boxes above, press Save, then try the test again. (Simple mode still works — order alerts wait on the Dashboard with WhatsApp buttons.)"));
      if (!s.admin_whatsapp)
        return redirect(res, "/owner/whatsapp?test=" + encodeURIComponent("Not sent: save your main admin number first — the test message goes to that number."));
      const r = await sendWhatsApp(s, s.admin_whatsapp, `${s.store_name} — WhatsApp connected ✓`);
      const note = r.sent
        ? "Test message sent to your main number on WhatsApp — you are connected."
        : `Not sent: Meta answered with an error (${r.reason}). Check the Phone Number ID and Access Token and try again.`;
      return redirect(res, "/owner/whatsapp?test=" + encodeURIComponent(note));
    }
    if (req.method === "POST" && path === "/owner/logout-all") {
      await bodyParams(req); // CSRF check (form carries the token)
      // Stateless sessions can't be deleted server-side, so bump the epoch:
      // every owner cookie issued under the old epoch stops verifying.
      setSetting("session_epoch", String(sessionEpoch() + 1));
      clearOwnerCookie(res);
      return redirect(res, "/owner/login");
    }
    if (req.method === "GET" && path === "/owner/social") return html(req, res, O.socialPage(s));
    if (req.method === "POST" && path === "/owner/social") {
      const f = await bodyParams(req);
      setSetting("facebook_url", String(f.facebook_url || "").slice(0, 200));
      setSetting("instagram_url", String(f.instagram_url || "").slice(0, 200));
      setSetting("social_autopost", f.social_autopost ? "1" : "0");
      return redirect(res, "/owner/social?saved=1");
    }
    if (req.method === "GET" && path === "/owner/backup") return html(req, res, O.backupPage(s, url.searchParams.get("note") || ""));
    if (req.method === "GET" && path === "/owner/backup/download") {
      try { db.exec("PRAGMA wal_checkpoint(TRUNCATE);"); } catch {}
      const data = await readFile(join(root, "data", "store.db"));
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=darzi-co-backup.db", ...SEC_HEADERS });
      res.end(data); return;
    }
    if (req.method === "GET" && path === "/owner/backup/export.json") {
      const dump = {};
      for (const t of ["settings", "products", "orders", "custom_requests", "discount_codes", "articles", "reviews", "ready_designs", "expenses", "persons", "khata_entries"])
        dump[t] = db.prepare(`SELECT * FROM ${t}`).all();
      // Never export secrets: the Gmail App Password and any password
      // override are dropped from the JSON export entirely.
      if (Array.isArray(dump.settings)) dump.settings = dump.settings.filter((r) => r.key !== "backup_app_password" && r.key !== "pw_override_hash");
      const body = JSON.stringify(dump, null, 2);
      res.writeHead(200, { "Content-Type": "application/json", "Content-Disposition": "attachment; filename=darzi-co-export.json", ...SEC_HEADERS });
      res.end(body); return;
    }
    // ---------- (v9) Automatic Gmail backup: settings + send-now --------
    if (req.method === "POST" && path === "/owner/backup/gmail") {
      const f = await bodyParams(req);
      setSetting("backup_gmail", String(f.backup_gmail || "").trim().slice(0, 120));
      // Empty password field = keep the saved one (it is never shown back).
      if (String(f.backup_app_password || "").trim()) setSetting("backup_app_password", String(f.backup_app_password).replace(/\s+/g, ""));
      setSetting("backup_freq", f.backup_freq === "daily" ? "daily" : "weekly");
      setSetting("backup_on", f.backup_on ? "1" : "0");
      return redirect(res, "/owner/backup?note=" + encodeURIComponent("Backup settings saved."));
    }
    if (req.method === "POST" && path === "/owner/backup/gmail/send") {
      await bodyParams(req);
      const note = await runGmailBackup("manual");
      return redirect(res, "/owner/backup?note=" + encodeURIComponent(note));
    }
    return html(req, res, O.loginPage(), 404);
  }

  return html(req, res, R.notFoundPage(s, path, base), 404);
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (res.headersSent) return;
    if (err && err.status === 413) return send(req, res, 413, "text/plain", "Request too large.");
    if (err && err.status === 403) return send(req, res, 403, "text/plain", "Forbidden — your form session has expired. Please reload the page and try again.");
    if (err && err.status === 400) {
      if ((req.headers["content-type"] || "").includes("application/json") || req.url.startsWith("/api/"))
        return json(req, res, { ok: false, error: "Invalid request data." }, 400);
      return send(req, res, 400, "text/plain", "Invalid request data.");
    }
    console.error(err);
    send(req, res, 500, "text/plain", "Something went wrong. Please try again.");
  });
}).listen(PORT, () => console.log(`Darzi & Co. store running at http://localhost:${PORT}  (Owner panel: /owner)`));
