import { waNumber } from "./whatsapp.js";
import { MEASUREMENT_FIELDS } from "./db.js";

// Server-side rendering per the Interface & Styling Specification:
// semantic HTML, spec header/drawer/bottom-nav, spec product cards,
// collection filter sheet, product gallery + accordions, bag/checkout,
// tracking timeline, editorial articles. Small vanilla JS in /app.js.
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const rs = (n) => "Rs " + Number(n || 0).toLocaleString("en-PK");
// Storefront price format (matches the reference store): PKR.9,490
export const pkr = (n) => "PKR." + Number(n || 0).toLocaleString("en-PK");
// CSRF hidden field — the server replaces __CSRF__ with the per-session
// token when the page is served (see server.js html()).
export const F = '<input type="hidden" name="_csrf" value="__CSRF__">';
// Payment config helpers (settings-driven, shared by checkout + orders API)
export const jazzTidFlow = (s) => s.pay_jazzcash_enabled === "1" && Boolean(String(s.pay_jazzcash_number || "").trim());
export const easyTidFlow = (s) => s.pay_easypaisa_enabled === "1" && Boolean(String(s.pay_easypaisa_number || "").trim());
export const cardGatewayOn = (s) => Boolean(String(s.pay_card_merchant_id || "").trim() && String(s.pay_card_api_key || "").trim() && String(s.pay_card_secret || "").trim());
// Service toggles (Owner Panel): a service is ON unless explicitly "0".
export const svcOn = (s, key) => s["svc_" + key] !== "0";
// The number the floating WhatsApp button chats to: support number if the
// owner saved one, otherwise the main admin number.
export const floatNumber = (s) => s.wa_support_number || s.admin_whatsapp || "";
export const stars = (r) => {
  const full = Math.round(Number(r) || 0);
  return "★".repeat(full) + "☆".repeat(Math.max(0, 5 - full));
};
export const pageOn = (s, key) => s["page_" + key] !== "0";
// Effective selling price: a sale price only counts when it is a real
// discount (0 < sale < price). Everywhere money is shown or charged
// must use this, never `sale_price || price` directly.
export const effPrice = (p) => (p.sale_price > 0 && p.sale_price < p.price ? p.sale_price : p.price);
const WA_PATH = "M16 3C9.4 3 4 8.3 4 14.9c0 2.6.8 5.1 2.4 7.2L4 29l7.1-2.3c1.5.8 3.2 1.2 4.9 1.2 6.6 0 12-5.3 12-11.9S22.6 3 16 3zm5.9 16.2c-.3.9-1.9 1.7-2.6 1.8-.7.1-1.5.2-5-1.1-4.2-1.7-6.9-6-7.1-6.3-.2-.3-1.7-2.3-1.7-4.3s1.1-3 1.4-3.5c.4-.4.8-.5 1-.5h.8c.3 0 .6-.1.9.7l1.3 3.1c.1.3.1.6-.1.9l-.6.8-.6.7c-.2.2-.4.4-.2.8.2.4 1 1.6 2.1 2.6 1.4 1.3 2.7 1.7 3 1.8.4.2.6.1.8-.1l1-1.2c.2-.3.4-.2.8-.1l3 1.5c.4.2.6.3.7.5 0 .1 0 .6-.2 1z";
export const waSvg = (size = 30) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true"><path fill="#fff" d="${WA_PATH}"/></svg>`;

export function deliveryHtml(p) {
  if (p.delivery === "paid" && Number(p.delivery_charge) > 0)
    return `<p class="delivery paid">Delivery ${pkr(p.delivery_charge)} on this suit</p>`;
  return `<p class="delivery free">FREE delivery on this suit</p>`;
}
export function stockLine(p) {
  if (p.stock <= 0) return `<p class="stock-line out">Sold out</p>`;
  if (p.stock <= 3) return `<p class="stock-line low">Only ${p.stock} left</p>`;
  return `<p class="stock-line in">In stock</p>`;
}

/* Grid cards: delivery + stock as ONE meta line (v5). On desktop the two
   spans stack like the old two lines; on mobile they join into a single
   small muted line. Sold-out omits the stock part — the Sold Out tag and
   the disabled button already say it. */
export function cardMetaLine(p) {
  const del = p.delivery === "paid" && Number(p.delivery_charge) > 0
    ? `<span class="cm-del paid">Delivery ${pkr(p.delivery_charge)}</span>`
    : `<span class="cm-del free">FREE delivery</span>`;
  if (p.stock <= 0) return `<p class="card-meta">${del}</p>`;
  const stk = p.stock <= 3
    ? `<span class="cm-stock low">Only ${p.stock} left</span>`
    : `<span class="cm-stock in">In stock</span>`;
  return `<p class="card-meta">${del}<span class="cm-sep"> · </span>${stk}</p>`;
}

export function layout(s, { title, description, path = "/", jsonLd = "", body, siteUrl, adsense = false, waText = "", season = "", tab = "" }) {
  const seoTitle = title ? `${title} — ${s.store_name}` : s.seo_title;
  const seoDesc = description || s.seo_description;
  const canonical = siteUrl ? siteUrl + path : path;
  const ogImage = (siteUrl || "") + "/images/hero-suit.webp";
  const mainNav = [
    ["/", "Home"],
    ...(pageOn(s, "women") ? [["/women", "Women"]] : []),
    ...(pageOn(s, "men") ? [["/men", "Men"]] : []),
    ...(pageOn(s, "trousers") ? [["/trousers", "Trousers"]] : []),
    ...(pageOn(s, "shirts") ? [["/shirts", "Shirts"]] : []),
    ...(pageOn(s, "designer") ? [["/designer", "Designer"]] : []),
    ...(pageOn(s, "custom") ? [["/custom", "Custom Designing"]] : []),
  ];
  const moreNav = [
    ...(pageOn(s, "articles") ? [["/articles", "Articles"]] : []),
    ["/track", "Track Order"],
    ["/size-guide", "Size Guide"],
    ["/install", "App"],
  ];
  // Header nav row (J.-style): shop categories first, in this order.
  const shopNav = [
    ...(pageOn(s, "women") ? [["/women", "Women"]] : []),
    ...(pageOn(s, "men") ? [["/men", "Men"]] : []),
    ...(pageOn(s, "trousers") ? [["/trousers", "Trousers"]] : []),
    ...(pageOn(s, "shirts") ? [["/shirts", "Shirts"]] : []),
    ...(pageOn(s, "designer") ? [["/designer", "Designer"]] : []),
    ...(pageOn(s, "custom") ? [["/custom", "Custom Designing"]] : []),
    ...(pageOn(s, "articles") ? [["/articles", "Articles"]] : []),
    ["/track", "Track Order"],
  ];
  const extraNav = [
    ["/size-guide", "Size Guide"],
    ["/install", "App"],
  ];
  const allNav = [...mainNav, ...moreNav];
  const wa = waNumber(floatNumber(s));
  const waMsg = waText || `Hello ${s.store_name || "Darzi & Co."}, I have a question about a suit.`;
  const waFloat = wa && svcOn(s, "wa_float") ? `<a class="wa-float" href="https://wa.me/${wa}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener" aria-label="Chat with us on WhatsApp" title="Chat with us">${waSvg(30)}</a>` : "";
  const saleActive = s.sale_ends && new Date(s.sale_ends).getTime() > Date.now();
  const saleBar = saleActive
    ? `<div class="salebar" role="region" aria-label="Sale">SALE is live — <span id="sale-countdown" data-ends="${esc(s.sale_ends)}">…</span> — discounts already applied on every suit</div>` : "";
  const announceMsgs = [s.announcement, "Custom stitching available across Pakistan"].filter(Boolean);
  // Tier 0 — thin warm utility bar (scrolls away): account links left, store message right.
  const utilityBar = `<div class="utility-bar"><div class="util-in">
    <nav class="util-links" aria-label="Account">
      <a href="/owner">Sign In</a>
      ${pageOn(s, "custom") ? `<a href="/custom">Gifting</a>` : ""}
      <a href="/track">Track Order</a>
    </nav>
    ${announceMsgs.length ? `<div class="util-msg" id="announce"><span class="msg" id="announce-msg">${esc(announceMsgs[0])}</span><button class="announce-close" id="announce-close" type="button" aria-label="Close announcement">✕</button></div>
  <script>window.ANNOUNCE=${JSON.stringify(announceMsgs).replace(/</g, "\\u003c")};</script>` : ""}
  </div></div>`;
  const bottomNav = `<nav class="bottom-nav" aria-label="Quick">
    <a href="/"${path === "/" ? ' aria-current="page"' : ""}><span class="bi" aria-hidden="true">⌂</span>Home</a>
    ${pageOn(s, "women") ? `<a href="/women"${path === "/women" ? ' aria-current="page"' : ""}><span class="bi" aria-hidden="true">👗</span>Women</a>` : pageOn(s, "men") ? `<a href="/men"${path === "/men" ? ' aria-current="page"' : ""}><span class="bi" aria-hidden="true">👔</span>Men</a>` : ""}
    ${pageOn(s, "custom") ? `<a href="/custom"${path === "/custom" ? ' aria-current="page"' : ""}><span class="bi" aria-hidden="true">✂</span>Custom</a>` : ""}
    <a href="/bag"${path === "/bag" ? ' aria-current="page"' : ""}><span class="bi" aria-hidden="true">🛍</span>Bag</a>
    <a href="/track"${path === "/track" ? ' aria-current="page"' : ""}><span class="bi" aria-hidden="true">📦</span>Track Order</a>
  </nav>`;
  // ---- Three-tier header (reference layout): tier 1 categories + centred
  // wordmark + text actions; tier 2 collection links; hover mega menus. ----
  const collBase = path.startsWith("/men") ? "/men" : "/women";
  const megaPanel = (base, tiles) => `<div class="mega" aria-hidden="true"><div class="mega-in">
      <nav class="mega-col" aria-label="Shop by category"><p class="mega-h">Shop by Category</p>
        <a href="${base}?season=Winter">Winter Collection</a>
        <a href="${base}?season=Summer">Summer Collection</a>
        <a href="${base}?new=1">New In</a>
        <a href="/sale">Sale</a></nav>
      <nav class="mega-col" aria-label="Featured styles"><p class="mega-h">Featured Styles</p>
        ${pageOn(s, "designer") ? `<a href="/designer">Designer Designs</a>` : ""}
        ${pageOn(s, "custom") ? `<a href="/custom">Custom Designing</a><a href="/custom#ready">Ready Designs</a>` : ""}</nav>
      <div class="mega-tiles">${tiles.filter(([href]) => { const k = ["women", "men", "trousers", "shirts", "designer", "custom"].find((x) => href.startsWith("/" + x)); return !k || pageOn(s, k); }).map(([href, img, cap]) => `<a class="mega-tile" href="${href}" tabindex="-1"><img src="${img}" alt="${esc(cap)} at ${esc(s.store_name)}" loading="lazy" width="300" height="400"><span>${esc(cap)}</span></a>`).join("")}</div>
    </div></div>`;
  const t1Cats = [
    ...(pageOn(s, "women") ? [{ href: "/women", label: "Women", mega: megaPanel("/women", [["/women?season=Winter", "/images/women-winter.jpg", "Winter Collection"], ["/designer", "/images/designer-design.webp", "Designer Designs"], ["/custom", "/images/custom-fabric.webp", "Custom Designing"]]) }] : []),
    ...(pageOn(s, "men") ? [{ href: "/men", label: "Men", mega: megaPanel("/men", [["/men?season=Winter", "/images/men-kurta.webp", "Kurta Collection"], ["/men", "/images/men-waistcoat.webp", "Waistcoats"], ["/trousers", "/images/trousers-shirts.webp", "Trousers & Shirts"]]) }] : []),
    ...(pageOn(s, "trousers") ? [{ href: "/trousers", label: "Trousers", mega: "" }] : []),
    ...(pageOn(s, "shirts") ? [{ href: "/shirts", label: "Shirts", mega: "" }] : []),
  ];
  const t2Links = [
    ["/#shop", "New In", tab === "new" || path === "/"],
    [`${collBase}?season=Winter`, "Winter", season === "Winter"],
    [`${collBase}?season=Summer`, "Summer", season === "Summer"],
    ...(pageOn(s, "designer") ? [["/designer", "Designer", path === "/designer"]] : []),
    ...(pageOn(s, "custom") ? [["/custom", "Custom Designing", path === "/custom"]] : []),
    ["/sale", "Sale", path === "/sale"],
  ];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(seoTitle)}</title>
<meta name="description" content="${esc(seoDesc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(seoTitle)}">
<meta property="og:description" content="${esc(seoDesc)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:site_name" content="${esc(s.store_name)}">
<meta name="theme-color" content="${esc(s.primary_colour)}">
<meta name="csrf-token" content="__CSRF__">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icons/icon-192.png">
<link rel="apple-touch-icon" href="/icons/icon-192.png">
<link rel="preload" href="/fonts/inter-regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<style>:root{--brand:${esc(s.primary_colour)};--accent:${esc(s.accent_colour)}}</style>
${jsonLd ? `<script type="application/ld+json">${jsonLd.replace(/</g, "\\u003c")}</script>` : ""}
${adsense && s.adsense_code ? s.adsense_code : ""}
</head>
<body class="shop">
<a class="skip-link" href="#main">Skip to content</a>
${saleBar}
${utilityBar}
<header class="site-header" id="site-header">
  <nav class="m-cats" aria-label="Shop categories">
    ${shopNav.map(([href, label]) => `<a href="${href}"${path === href ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
  </nav>
  <div class="tier1"><div class="t1-in">
    <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-label="Open menu" aria-expanded="false"><span class="mb-ic" aria-hidden="true">☰</span><span class="m-cap">Menu</span></button>
    <nav class="t1-cats" aria-label="Shop categories">
      ${t1Cats.map((c) => `<div class="t1-item${c.mega ? " has-mega" : ""}"><a class="t1-cat" href="${c.href}"${path === c.href ? ' aria-current="page"' : ""}>${c.label}</a>${c.mega || ""}</div>`).join("")}
    </nav>
    <a class="logo-word" href="/" aria-label="${esc(s.store_name)} — home">${esc(s.store_name)}</a>
    <div class="t1-actions">
      <button class="t1-act" id="search-toggle" type="button" aria-label="Search suits"><span class="ic" aria-hidden="true">⌕</span><span class="lbl">Search</span></button>
      <a class="t1-act act-wish" href="/wishlist" aria-label="Wishlist"><span class="ic" aria-hidden="true">♡</span><span class="lbl">Wishlist</span><span class="count-badge" id="wish-count">0</span></a>
      <a class="t1-act" href="/bag" aria-label="Shopping bag"><span class="ic" aria-hidden="true">🛍</span><span class="lbl">Bag</span><span class="count-badge" id="bag-count">0</span></a>
    </div>
  </div></div>
  <div class="tier2"><div class="t2-in">
    <span class="pak"><span class="pak-flag" aria-hidden="true"></span>PAK</span>
    <nav class="t2-nav" aria-label="Collections">
      ${t2Links.map(([href, label, active]) => `<a href="${href}"${active ? ' class="active" aria-current="page"' : ""}>${label}</a>`).join("")}
    </nav>
  </div></div>
  <form class="search-box" id="search-box" action="/search" method="get" role="search">
    <label class="fine" for="site-search">Search the whole store</label>
    <input id="site-search" name="q" type="search" placeholder="Search suits, kurtas, designs…" autocomplete="off">
    <button class="btn small" type="submit">Search</button>
  </form>
</header>
<div class="drawer-backdrop" id="drawer-backdrop"></div>
<aside class="drawer" id="drawer" aria-label="Menu">
  <div class="drawer-head"><span class="logo-word-sm">${esc(s.store_name)}</span>
  <button class="icon-btn" id="drawer-close" type="button" aria-label="Close menu">✕</button></div>
  ${allNav.map(([href, label]) => `<a class="drawer-link" href="${href}"${href === path ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
  <p class="drawer-label">Shop by Category</p>
  ${pageOn(s, "women") ? `<a class="drawer-link" href="/women?season=Winter">Women — Winter Collection</a><a class="drawer-link" href="/women?season=Summer">Women — Summer Collection</a><a class="drawer-link" href="/women?new=1">Women — New In</a>` : ""}
  ${pageOn(s, "men") ? `<a class="drawer-link" href="/men?season=Winter">Men — Winter Collection</a><a class="drawer-link" href="/men?season=Summer">Men — Summer Collection</a><a class="drawer-link" href="/men?new=1">Men — New In</a>` : ""}
  <a class="drawer-link" href="/sale">Sale</a>
  <p class="drawer-label">Featured Styles</p>
  ${pageOn(s, "designer") ? `<a class="drawer-link" href="/designer">Designer Designs</a>` : ""}
  ${pageOn(s, "custom") ? `<a class="drawer-link" href="/custom">Custom Designing</a><a class="drawer-link" href="/custom#ready">Ready Designs</a>` : ""}
  <a class="drawer-link" href="/bag">Bag</a>
  <a class="drawer-link" href="/wishlist">Wishlist</a>
  <a class="drawer-link" href="/size-guide">Size Guide</a>
</aside>
<main id="main">${body}</main>
<footer>
  <div class="footer-grid jfooter">
    <section><p class="f-title">Contact</p>
      ${s.phone ? `<p class="f-contact">${esc(s.phone)}</p>` : ""}
      <p class="f-contact">(Mon – Sat: 9:30am – 10:00pm | Sun: 11am – 8pm)</p>
      ${s.email ? `<p class="f-contact">${esc(s.email)}</p>` : ""}
      ${s.address ? `<p class="f-contact">${esc(s.address)}</p>` : ""}
      ${wa ? `<p class="f-contact"><a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp Us</a></p>` : ""}
    </section>
    <section><p class="f-title">Company</p>
      <a href="/about">About Us</a>
      ${pageOn(s, "articles") ? `<a href="/articles">Articles</a>` : ""}
      <a href="/size-guide">Size Guide</a>
      <a href="/install">Store App</a>
      <a href="/contact">Contact</a>
    </section>
    <section><p class="f-title">Customer Support</p>
      <a href="/contact">Contact Us</a>
      <a href="/track">Track My Order</a>
      <a href="/terms">Returns &amp; Exchange</a>
      <a href="/terms">Delivery Information</a>
      <a href="/contact">Payment Guide</a>
    </section>
    <section><p class="f-title">Connect</p>
      ${s.facebook_url ? `<a href="${esc(s.facebook_url)}" target="_blank" rel="noopener">Facebook</a>` : ""}
      ${s.instagram_url ? `<a href="${esc(s.instagram_url)}" target="_blank" rel="noopener">Instagram</a>` : ""}
      ${s.x_url ? `<a href="${esc(s.x_url)}" target="_blank" rel="noopener">X</a>` : ""}
      ${s.youtube_url ? `<a href="${esc(s.youtube_url)}" target="_blank" rel="noopener">YouTube</a>` : ""}
      ${s.pinterest_url ? `<a href="${esc(s.pinterest_url)}" target="_blank" rel="noopener">Pinterest</a>` : ""}
      ${s.linkedin_url ? `<a href="${esc(s.linkedin_url)}" target="_blank" rel="noopener">LinkedIn</a>` : ""}
      ${!s.facebook_url && !s.instagram_url && !s.x_url && !s.youtube_url && !s.pinterest_url && !s.linkedin_url ? `<p class="f-contact">Follow us — social links coming soon.</p>` : ""}
    </section>
    ${svcOn(s, "newsletter") ? `<section class="nl-block"><p class="f-title">Sign Up for Our Newsletter</p>
      <form class="newsletter nl-arrow" id="newsletter-form" novalidate>
        <div class="nl-row">
          <label class="sr-only" for="nl-email">Email address</label>
          <input id="nl-email" type="email" placeholder="Email Address" autocomplete="email" required>
          <button class="nl-btn" type="submit" aria-label="Subscribe">→</button>
        </div>
        <span class="consent">By providing your email, you agree to receive occasional news and offers from ${esc(s.store_name)}. Unsubscribe any time.</span>
        <span class="nl-msg" id="nl-msg" role="status"></span>
      </form>
    </section>` : ""}
  </div>
  <div class="pay-chips" aria-label="Payment methods we accept">
    <span class="pay-chip">VISA</span><span class="pay-chip">Mastercard</span><span class="pay-chip">COD</span><span class="pay-chip">JazzCash</span><span class="pay-chip">EasyPaisa</span><span class="pay-chip">Bank Transfer</span>
  </div>
  <div class="footer-legal">
    <p class="legal-links"><a href="/terms">Terms &amp; Conditions</a> · <a href="/privacy">Privacy Policy</a></p>
    <p class="legal-copy">© ${new Date().getFullYear()} ${esc(s.store_name)}. All Rights Reserved</p>
  </div>
</footer>
${bottomNav}
${waFloat}
<div id="toast-region" aria-live="polite" aria-atomic="false"></div>
<script src="/app.js" defer></script>
</body>
</html>`;
}

export function priceHtml(p) {
  if (p.sale_price > 0 && p.sale_price < p.price) {
    const off = Math.round((1 - p.sale_price / p.price) * 100);
    return `<span class="price">${pkr(p.sale_price)}</span> <s>${pkr(p.price)}</s> <span class="off">${off}% OFF</span>`;
  }
  return `<span class="price">${pkr(p.price)}</span>`;
}
export function offBadge(p) {
  if (p.sale_price > 0 && p.sale_price < p.price) {
    const off = Math.round((1 - p.sale_price / p.price) * 100);
    return `<span class="badge offb">−${off}% OFF</span>`;
  }
  return "";
}
export function stockHtml(p) {
  if (p.stock <= 0) return `<span class="badge soldout">SOLD OUT</span>`;
  if (p.stock <= 3) return `<span class="badge low">Only ${p.stock} left</span>`;
  return "";
}
const FALLBACK_IMG = "/images/suit-navy.svg";
const BAG_SVG = `<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.2 12.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3L5 8Z"/><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10"/><path d="M12 13v6M9 16h6" stroke-width="1.5"/></svg>`;
// (v9) All photos of a ready design: the main image plus up to 2 extras.
export function designImages(d) {
  let extras = [];
  try { extras = JSON.parse(d.images || "[]"); if (!Array.isArray(extras)) extras = []; } catch { extras = []; }
  return [d.image, ...extras.map((u) => String(u || "").trim()).filter(Boolean)].filter(Boolean).slice(0, 3);
}
// Small thumbnail strip for a design's extra photos (used on design cards).
export function designThumbs(d) {
  const imgs = designImages(d);
  if (imgs.length < 2) return "";
  return `<div class="design-thumbs">${imgs.map((u) => `<img src="${esc(u)}" alt="${esc(d.name)} — another view" loading="lazy" width="54" height="54">`).join("")}</div>`;
}

export function productCard(p, { reviews = true, cls = "" } = {}) {
  const sold = p.stock <= 0;
  const onSale = p.sale_price > 0 && p.sale_price < p.price;
  const tag = sold ? `<span class="jtag sold">Sold Out</span>` : onSale ? `<span class="jtag sale">Sale</span>` : p._new ? `<span class="jtag">New In</span>` : "";
  const sizeList = String(p.sizes || "M").split(",").map((x) => x.trim()).filter(Boolean);
  const quick = sold ? "" : `<a class="quick-add" href="/product/${esc(p.slug)}" data-quick="${p.id}" data-sizes="${sizeList.length}" data-size="${esc(sizeList[0] || "M")}" data-slug="${esc(p.slug)}" aria-label="Quick add ${esc(p.name)} to bag" title="Quick add">${BAG_SVG}</a>`;
  return `<article class="card${sold ? " soldout-card" : ""}${cls ? " " + cls : ""}" data-name="${esc(p.name.toLowerCase())}" data-category="${esc(p.category)}" data-colour="${esc(p.colour)}" data-price="${effPrice(p)}" data-rating="${p.rating}">
  <a class="card-img" href="/product/${esc(p.slug)}"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" width="600" height="800" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'"></a>
  ${tag}
  <button class="wish-btn" type="button" data-wish="${p.id}" aria-label="Save ${esc(p.name)} to wishlist">♥</button>
  ${quick}
  <div class="card-body">
    ${p.tag ? `<p class="pick-tag">${esc(p.tag)}</p>` : ""}
    <h3 class="jname"><a href="/product/${esc(p.slug)}">${esc(p.name)}</a></h3>
    ${reviews ? `<p class="rating" aria-label="Rated ${p.rating} out of 5">${stars(p.rating)} <span class="rcount">(${p.rating_count})</span></p>` : ""}
    <p class="price-row">${onSale ? `<span class="price">${pkr(p.sale_price)}</span> <s>${pkr(p.price)}</s> <span class="off">−${Math.round((1 - p.sale_price / p.price) * 100)}%</span>` : `<span class="price">${pkr(p.price)}</span>`}</p>
    ${cardMetaLine(p)}
    <div class="card-actions">
      <button class="btn small addbag" type="button" data-add="${p.id}" ${sold ? "disabled" : ""}>${sold ? "Sold Out" : "Add to Bag"}</button>
    </div>
  </div>
</article>`;
}

function filterBar(products, { searchAction = null } = {}) {
  const cats = [...new Set(products.map((p) => p.category))];
  const colours = [...new Set(products.map((p) => p.colour))];
  return `<div class="filter-tools">
    <button class="fs-btn" type="button" id="sheet-open" aria-expanded="false">Filter and Sort</button>
  </div>
  <div class="filters" id="filter-sheet" role="group" aria-label="Filters">
    <span class="sheet-title">Filters &amp; Sort</span>
    <input id="f-search" type="search" placeholder="Search suits…" aria-label="Search suits" ${searchAction ? `data-search-page="${esc(searchAction)}"` : ""}>
    ${cats.length > 1 ? `<select id="f-cat" aria-label="Category"><option value="">All types</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select>` : ""}
    ${colours.length > 1 ? `<select id="f-colour" aria-label="Colour"><option value="">All colours</option>${colours.map((c) => `<option>${esc(c)}</option>`).join("")}</select>` : ""}
    <select id="f-sort" aria-label="Sort"><option value="">Sort: Featured</option><option value="low">Price: Low to High</option><option value="high">Price: High to Low</option><option value="rating">Top Rated</option></select>
    <span class="result-count" id="result-count" aria-live="polite"></span>
    <div class="sheet-actions">
      <button class="btn ghost" type="button" id="sheet-reset">Reset</button>
      <button class="btn" type="button" id="sheet-apply">Apply Filters</button>
    </div>
  </div>
  <div class="chips" id="active-chips" aria-label="Active filters"></div>`;
}

function collTabs(basePath, season, tab) {
  const link = (href, label, active) => `<a class="ctab${active ? " active" : ""}" href="${href}"${active ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<nav class="coll-tabs" aria-label="Collection filters">
    ${link(basePath, "All", !season && tab !== "new")}
    ${link(`${basePath}?season=Winter`, "Winter", season === "Winter")}
    ${link(`${basePath}?season=Summer`, "Summer", season === "Summer")}
    ${link(`${basePath}?new=1${season ? "&season=" + encodeURIComponent(season) : ""}`, "New In", tab === "new")}
    ${link("/sale", "Sale", false)}
  </nav>`;
}

function collHead(title, count, crumbItems) {
  return `${crumbs(crumbItems)}
  <div class="coll-head"><h1 class="coll-title">${esc(title)}</h1><span class="coll-count">/ ${count} Product${count === 1 ? "" : "s"}</span></div>`;
}

export function categoryGrid({ products, emptyText, reviews = true }) {
  if (!products.length) return `<div class="empty-note"><h2>Coming soon</h2><p>${esc(emptyText)}</p><a class="btn ghost" href="/">Back to Home</a></div>`;
  const newest = new Set([...products].sort((a, b) => b.id - a.id).slice(0, 4).map((p) => p.id));
  const marked = products.map((p) => (newest.has(p.id) ? { ...p, _new: 1 } : p));
  return `${filterBar(products)}<div class="grid coll-grid" id="grid">${marked.map((p) => productCard(p, { reviews })).join("")}</div>
  <p class="showing">Showing 1–${products.length} of ${products.length} Products</p>
  <div id="no-results" class="empty-note" hidden><h3>No suits found</h3><p>Try changing filters or search another term.</p><button class="btn ghost" type="button" id="clear-filters">Clear filters</button></div>`;
}

const crumbs = (items) => `<nav class="crumbs" aria-label="Breadcrumb">${items.map(([href, label], i) => i < items.length - 1 ? `<a href="${href}">${esc(label)}</a> / ` : `<span aria-current="page">${esc(label)}</span>`).join("")}</nav>`;
const crumbLd = (items, siteUrl) => JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([href, label], i) => ({ "@type": "ListItem", position: i + 1, name: label, item: (siteUrl || "") + href })) });

const TRUST = [
  ["✂", "Custom Tailoring", "Stitched to your measurements"],
  ["🔒", "Secure Checkout", "Cash on Delivery available"],
  ["📦", "Order Tracking", "Follow every step online"],
  ["🚚", "Nationwide Delivery", "All over Pakistan"],
];
const trustStrip = `<section class="trust-strip" aria-label="Why shop with us"><div class="trust-in">
  ${TRUST.map(([ic, t, sub]) => `<div class="trust-item"><span style="font-size:22px" aria-hidden="true">${ic}</span><span>${t}<small>${sub}</small></span></div>`).join("")}
</div></section>`;

export function homePage(s, products, seoArticle, siteUrl) {
  const featured = products.slice(0, 8);
  const trending = [...products].sort((a, b) => (b.rating - a.rating) || (b.rating_count - a.rating_count)).slice(0, 8);
  const tiles = [
    ["women", "/women", "Women", "/images/women-winter.jpg", "Women's collection"],
    ["men", "/men", "Men", "/images/men-suit.jpg", "Men's collection"],
    ["trousers", "/trousers", "Trousers", "/images/trousers-shirts.webp", "Trousers collection"],
    ["shirts", "/shirts", "Shirts", "/images/men-kurta.webp", "Shirts collection"],
    ["designer", "/designer", "Designer", "/images/designer-board.jpg", "Designer designs"],
    ["custom", "/custom", "Custom Designing", "/images/custom-emerald.jpg", "Custom designing studio"],
  ].filter(([key]) => pageOn(s, key));
  const body = `
<section class="hero-banner">
  <img class="hero-banner-img" src="/images/hero-suit.webp" alt="Perfectly tailored suit from ${esc(s.store_name)}" width="1600" height="900" fetchpriority="high">
  <div class="hero-banner-overlay"><div class="wrap">
    <p class="label">Premium Bespoke Tailoring</p>
    <h1>${esc(s.hero_title)}</h1>
    <p class="lede">${esc(s.hero_text)}</p>
    <div class="hero-cta">
      <a class="btn" href="#shop">Shop Now</a>
      ${pageOn(s, "custom") ? `<a class="btn ghost light" href="/custom">Design Your Suit</a>` : ""}
    </div>
  </div></div>
</section>
${trustStrip}
${tiles.length ? `<section class="section cat-section"><div class="wrap">
  <h2 class="home-h2 center">Shop by Category</h2>
  <div class="cat-tiles">${tiles.map(([, href, label, img, alt]) => `<a class="cat-tile" href="${href}"><span class="cat-tile-img"><img src="${img}" alt="${esc(alt)} at ${esc(s.store_name)}" loading="lazy" width="400" height="533"></span><span class="cat-tile-label">${label}</span></a>`).join("")}</div>
</div></section>` : ""}
<section id="shop" class="section" style="padding-top:1rem"><div class="wrap">
  <div class="section-head"><h2 class="home-h2">New Arrivals</h2><a class="view-all" href="/search">See All</a></div>
  ${featured.length ? `<div class="grid">${featured.map((p, i) => productCard(p, { reviews: svcOn(s, "reviews"), cls: i >= 4 ? "m-extra" : "" })).join("")}</div>` : `<div class="empty-note"><h2>Coming soon</h2><p>Our first suits are being stitched. Please check back shortly.</p></div>`}
</div></section>
${pageOn(s, "designer") ? `<section class="promo-banner">
  <img src="/images/designer-design.webp" alt="A designer design from ${esc(s.store_name)}" loading="lazy" width="1600" height="700">
  <div class="promo-overlay"><div class="wrap">
    <p class="label">Made to Order</p>
    <h2>Designer Designs</h2>
    <p>Original designs from our studio, stitched to your own measurements.</p>
    <a class="btn" href="/designer">Explore Designs</a>
  </div></div>
</section>` : ""}
<section class="section"><div class="wrap">
  <div class="section-head"><h2 class="home-h2">Trending</h2><a class="view-all" href="/search">See All</a></div>
  ${trending.length ? `<div class="grid">${trending.map((p, i) => productCard(p, { reviews: svcOn(s, "reviews"), cls: i >= 4 ? "m-extra" : "" })).join("")}</div>` : `<div class="empty-note"><h2>Coming soon</h2><p>Our most-loved suits will appear here as soon as the first suits are added to the store.</p></div>`}
</div></section>
${pageOn(s, "custom") ? `<section class="section section-warm" style="padding-top:3rem;padding-bottom:3rem"><div class="wrap">
  <div class="split-banner">
    <img src="/images/custom-fabric.webp" alt="Fabrics in the ${esc(s.store_name)} tailoring studio" loading="lazy" width="800" height="600">
    <div>
      <p class="label">The Custom Studio</p>
      <h2 class="home-h2">A Suit Stitched Only for You</h2>
      <p>Pick your colour, set the depth, send your measurements — our tailors stitch the suit to your body, not to a size chart.</p>
      <a class="btn" href="/custom">Start Your Design</a>
    </div>
  </div>
</div></section>` : ""}
<section class="section studio-strip"><div class="wrap center">
  <h2 class="home-h2 center">Visit Our Studio</h2>
  <p class="studio-line">Your favourites, tailored and delivered to your door — or message us any time.</p>
  ${s.phone ? `<p class="studio-contact">${esc(s.phone)}</p>` : ""}
  <p class="studio-line">Mon – Sat: 9am – 9pm · Sun: 11am – 8pm</p>
  ${s.email ? `<p class="studio-contact">${esc(s.email)}</p>` : ""}
  ${s.address ? `<p class="studio-line">${esc(s.address)}</p>` : ""}
</div></section>
${seoArticle ? `<section class="section section-soft" style="padding-top:2.5rem"><div class="wrap"><div class="seo-wrap" id="seo-wrap">${articleBodyHtml(seoArticle)}</div><p class="seo-more-row"><button class="btn ghost seo-more" id="seo-more" type="button" aria-expanded="false">Read more</button></p>${s.adsense_code ? `<div class="ad-slot" role="complementary" aria-label="Advertisement">Advertisement</div>` : ""}<p><a href="/articles/${esc(seoArticle.slug)}">Read this guide on its own page →</a></p></div></section>` : ""}`;
  const faq = [
    ["Does Darzi & Co deliver all over Pakistan?", "Yes. Orders are delivered across Pakistan, usually within 2–4 working days. Some suits carry free delivery, and every product page states clearly whether delivery is free or what the delivery charge is."],
    ["Is cash on delivery available?", "Yes, cash on delivery is available, so you pay only when your suit reaches your doorstep."],
    ["Can I get a suit stitched to my own measurements?", "Yes. On the Custom Designing page you can pick a colour, set the colour depth and send your measurements. Our team stitches the suit to your size."],
    ["How do I order a designer design?", "Open the Designer Designs page, choose the design you like and tap “Order This Design”. Send your size and measurements, and the design is tailored for you within the stated tailoring time."],
    ["What if the size does not fit?", "Check the size guide before ordering to reduce mistakes, and if something still is not right, easy returns are available within 7 days under the store's return policy."],
  ];
  const jsonLd = JSON.stringify([
    { "@context": "https://schema.org", "@type": "ClothingStore", name: s.store_name, description: s.seo_description, url: siteUrl || "/",
      department: ["Women", "Men", "Trousers", "Shirts", "Designer Designs", "Custom Tailoring"].map((name) => ({ "@type": "DepartmentStore", name })) },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ]);
  return layout(s, { path: "/", body, jsonLd, siteUrl, adsense: true });
}

export function genderPage(s, gender, products, season, siteUrl, tab = "") {
  const basePath = gender === "Women" ? "/women" : "/men";
  const title = season ? `${gender} — ${season}` : tab === "new" ? `${gender} — New In` : gender;
  const body = `<div class="wrap">${collHead(title, products.length, [["/", "Home"], [basePath, gender]])}
  <div class="coll-bar">${collTabs(basePath, season, tab)}</div>
  <div class="coll-body">${categoryGrid({ reviews: svcOn(s, "reviews"), products, emptyText: `New ${gender.toLowerCase()}'s suits for this season are coming soon. Please check the other season tab, or design your own in Custom Designing.` })}</div>
  </div>`;
  return layout(s, { title: `${gender}'s Suits${season ? " — " + season : ""}`, path: basePath, season, tab, body, jsonLd: crumbLd([["/", "Home"], [basePath, gender]], siteUrl), siteUrl });
}

export function itemPage(s, kind, products, season, siteUrl, tab = "") {
  const isTrousers = kind === "trousers";
  const title = isTrousers ? "Trousers" : "Shirts";
  const head = season ? `${title} — ${season}` : tab === "new" ? `${title} — New In` : title;
  const body = `<div class="wrap">${collHead(head, products.length, [["/", "Home"], ["/" + kind, title]])}
  <div class="coll-bar">${collTabs("/" + kind, season, tab)}</div>
  <div class="coll-body">${categoryGrid({ reviews: svcOn(s, "reviews"), products, emptyText: `New ${title.toLowerCase()} are coming soon. New stock is added from the Owner Panel and appears here automatically.` })}</div>
  </div>`;
  return layout(s, { title, path: "/" + kind, season, tab, body, jsonLd: crumbLd([["/", "Home"], ["/" + kind, title]], siteUrl), siteUrl });
}

export function salePage(s, products, siteUrl) {
  const body = `<div class="wrap">${collHead("Sale", products.length, [["/", "Home"], ["/sale", "Sale"]])}
  <div class="coll-body">${categoryGrid({ reviews: svcOn(s, "reviews"), products, emptyText: "No suits are on sale right now. When a discount is set in the Owner Panel, the suit appears here automatically." })}</div>
  </div>`;
  return layout(s, { title: "Sale", path: "/sale", body, jsonLd: crumbLd([["/", "Home"], ["/sale", "Sale"]], siteUrl), siteUrl });
}

export function searchPage(s, products, q, siteUrl) {
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/search", "Search"]])}
  <div class="page-head"><h1>Search Results</h1><p>Showing suits matching “${esc(q)}” across the whole store.</p></div>
  <div class="section" style="padding:1rem 0 3.5rem">${products.length ? categoryGrid({ reviews: svcOn(s, "reviews"), products, emptyText: "" }) : `<div class="empty-note"><h3>No suits found</h3><p>Try changing filters or search another term.</p><a class="btn ghost" href="/">Back to Home</a></div>`}</div>
  </div>
  ${q ? `<script>window.SEARCH_Q=${JSON.stringify(q).replace(/</g, "\\u003c")};</script>` : ""}`;
  return layout(s, { title: "Search", path: "/search", body, siteUrl });
}

export function designerPage(s, designs, siteUrl) {
  const body = `<div class="wrap">${collHead("Designer Designs", designs.length, [["/", "Home"], ["/designer", "Designer Designs"]])}
  <p class="coll-sub">Original designs by our fashion designer. See a design you love? Tap <strong>Order This Design</strong> and we will stitch it for your measurements.</p>
  <div class="coll-body">
  ${designs.length ? `<div class="grid">${designs.map((d) => `<article class="card">
    <a class="card-img" href="/custom?design=${d.id}"><img src="${esc(d.image)}" alt="${esc(d.name)}" loading="lazy" width="600" height="630" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'"></a>
    <div class="card-body"><p class="card-cat">Designer Design</p><h3>${esc(d.name)}</h3>${designThumbs(d)}
    <p>${esc(d.description)}</p>
    <p class="price-row"><span class="price">${pkr(d.price)}</span></p>
    <p class="delivery free">FREE delivery on designer orders</p>
    ${svcOn(s, "ready_order") ? `<div class="card-actions"><a class="btn small" href="/custom?design=${d.id}">Order This Design</a></div>` : ""}</div></article>`).join("")}</div>`
    : `<div class="empty-note"><h2>Coming soon</h2><p>Our designer is preparing the first designs. They will appear here as soon as they are added — no empty boxes, ever.</p></div>`}
  </div></div>`;
  return layout(s, { title: "Designer Designs", path: "/designer", body, jsonLd: crumbLd([["/", "Home"], ["/designer", "Designer Designs"]], siteUrl), siteUrl });
}

export function productPage(s, p, reviews, related = [], siteUrl) {
  const sizes = String(p.sizes).split(",").map((x) => x.trim()).filter(Boolean);
  const allSizes = [...new Set([...sizes, "Custom"])];
  const shareUrl = (siteUrl || "") + "/product/" + p.slug;
  const shareText = encodeURIComponent(`${p.name} — ${pkr(effPrice(p))} at ${s.store_name}`);
  const wa = waNumber(s.admin_whatsapp);
  const sold = p.stock <= 0;
  let extraImgs = [];
  try { extraImgs = JSON.parse(p.images || "[]"); if (!Array.isArray(extraImgs)) extraImgs = []; } catch { extraImgs = []; }
  const gallery = [p.image, ...extraImgs.map((u) => String(u || "").trim()).filter(Boolean)].slice(0, 4);
  const body = `
<div class="wrap">${crumbs([["/", "Home"], [p.gender === "Women" ? "/women" : "/men", p.gender], ["/product/" + p.slug, p.name]])}
<article class="product">
  <div class="gallery">
    <div class="gallery-main"><div class="gallery-track" id="gallery-track">
      ${gallery.map((g) => `<img src="${esc(g)}" alt="${esc(p.name)}" width="700" height="700" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">`).join("")}
    </div><div class="badges">${offBadge(p)}${stockHtml(p)}</div></div>
    <div class="gallery-thumbs">${gallery.map((g, i) => `<img src="${esc(g)}" alt="${esc(p.name)} view ${i + 1}" width="68" height="68" data-thumb="${i}" class="${i === 0 ? "active" : ""}">`).join("")}</div>
    <div class="gallery-dots" id="gallery-dots">${gallery.map((_, i) => `<span class="${i === 0 ? "active" : ""}"></span>`).join("")}</div>
  </div>
  <div class="product-info">
    <p class="card-cat">${esc(p.gender)} · ${esc(p.category)} · ${esc(p.season)}</p>
    <h1>${esc(p.name)}</h1>
    ${svcOn(s, "reviews") ? `<p class="rating">${stars(p.rating)} ${p.rating} <span class="rcount">(${p.rating_count} reviews)</span></p>` : ""}
    <p class="price-row">${priceHtml(p)}</p>
    ${s.sale_ends && new Date(s.sale_ends).getTime() > Date.now() ? `<p class="fine" style="color:var(--sale);font-weight:700">Sale ends <span data-ends-inline="${esc(s.sale_ends)}">${esc(String(s.sale_ends).slice(0, 10))}</span> — order before it finishes.</p>` : ""}
    <p>${esc(p.description)}</p>
    <form id="buy-form" class="buy-box">
      <div><span class="seg-label" id="colour-label">Colour</span>
        <div class="seg" role="group" aria-labelledby="colour-label"><button type="button" aria-pressed="true"><span class="swatch" style="background:${esc(p.colour.toLowerCase())}"></span> ${esc(p.colour)}</button></div></div>
      <div><span class="seg-label" id="size-label">Size — <a href="/size-guide">Size guide</a></span>
        <div class="seg" id="size-seg" role="group" aria-labelledby="size-label">
          ${allSizes.map((z, i) => `<button type="button" data-size="${esc(z)}" aria-pressed="${i === 0}">${esc(z)}</button>`).join("")}
        </div><input type="hidden" id="buy-size" value="${esc(allSizes[0] || "M")}"></div>
      <div><span class="seg-label" id="fit-label">Fit</span>
        <div class="seg" id="fit-seg" role="group" aria-labelledby="fit-label">
          ${["Regular Fit", "Slim Fit", "Tailored Fit", "Custom Fit"].map((f, i) => `<button type="button" data-fit="${f}" aria-pressed="${i === 0}">${f.replace(" Fit", "")}</button>`).join("")}
        </div><input type="hidden" id="buy-fit" value="Regular Fit"></div>
      <div><span class="seg-label" id="qty-label">Quantity</span>
        <div class="qty"><button type="button" id="qty-minus" aria-label="Decrease quantity">−</button><input id="buy-qty" type="number" min="1" max="${Math.max(1, p.stock)}" value="1" aria-labelledby="qty-label"><button type="button" id="qty-plus" aria-label="Increase quantity">+</button></div>
        ${p.stock <= 3 && p.stock > 0 ? `<p class="stock-line low" style="margin-top:.35rem">Only ${p.stock} left — order soon.</p>` : ""}</div>
      <div class="delivery-box">${deliveryHtml(p)}<p style="margin:.2rem 0 0">Delivered across Pakistan in 2–4 working days. Cash on Delivery available. Easy returns within 7 days — see Terms &amp; Conditions.</p></div>
      <div class="buy-actions">
        <button class="btn" type="submit" id="add-btn" ${sold ? "disabled" : ""}>${sold ? "Sold Out" : "Add to Bag"}</button>
        <button class="btn ghost" type="button" id="buy-now" ${sold ? "disabled" : ""}>Buy Now</button>
      </div>
      <p style="margin:0"><button class="btn small ghost" type="button" data-wish="${p.id}">♥ Save to Wishlist</button>
      ${wa ? `<a class="btn small ghost" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hello ${s.store_name}, I have a question about ${p.name} (${shareUrl})`)}">Ask on WhatsApp</a>` : ""}</p>
      <p class="fine" style="margin:0">Payments: Cash on Delivery, Bank Transfer, JazzCash and EasyPaisa. For wallet payments you send the amount to our account number shown at checkout and enter the Transaction ID — we verify it before dispatch.</p>
      <p class="share">Share:
        <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener">Facebook</a> ·
        <a href="https://wa.me/?text=${shareText}%20${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener">WhatsApp</a> ·
        <a href="https://twitter.com/intent/tweet?text=${shareText}&url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener">X</a>
      </p>
    </form>
    <div class="accordions">
      <details class="acc" open><summary>Description</summary><div class="acc-body"><p>${esc(p.description)}</p></div></details>
      <details class="acc"><summary>Fabric and stitching</summary><div class="acc-body"><p>${esc(p.category)} in ${esc(p.colour)}, ${esc(p.season.toLowerCase())} fabric chosen for Pakistani weather, stitched and finished by our own tailoring team and quality-checked before dispatch.</p></div></details>
      <details class="acc"><summary>Size guide</summary><div class="acc-body">${SIZE_GUIDE_TABLE}</div></details>
      <details class="acc"><summary>Delivery and return</summary><div class="acc-body"><p>${p.delivery === "paid" && Number(p.delivery_charge) > 0 ? `Delivery charge for this suit: ${pkr(p.delivery_charge)}.` : "This suit carries FREE delivery."} Delivery across Pakistan in 2–4 working days. Returns and exchanges within 7 days in original, unworn condition — full terms on the <a href="/terms">Terms &amp; Conditions</a> page.</p></div></details>
      <details class="acc"><summary>Care instructions</summary><div class="acc-body"><p>Dry clean embroidered and winter suits; wash lawn and cotton cold with similar colours and dry in shade. Hang waistcoats on a wide hanger so the structure keeps its shape.</p></div></details>
    </div>
  </div>
</article>
<div class="sticky-buy"><span class="price">${pkr(effPrice(p))}</span><button class="btn" type="button" id="sticky-add" ${sold ? "disabled" : ""}>${sold ? "Sold Out" : "Add to Bag"}</button></div>
</div>
${related.length ? `<section class="wrap related"><h2>You May Also Like</h2><div class="grid" style="margin:1rem 0 3rem">${related.map((p) => productCard(p, { reviews: svcOn(s, "reviews") })).join("")}</div></section>` : ""}
${svcOn(s, "reviews") ? `<section class="wrap"><h2>Reviews</h2>
  ${reviews.length ? reviews.map((r) => `<article class="review"><p>${stars(r.rating)} <strong>${esc(r.name)}</strong></p><p>${esc(r.comment)}</p></article>`).join("") : "<p>No reviews yet.</p>"}
  <form method="post" action="/product/${esc(p.slug)}/review" class="form" style="margin-bottom:3rem">${F}
    <h3 style="font-family:Manrope,sans-serif;font-size:17px">Write a review</h3>
    <label>Your name <input name="name" required maxlength="60" autocomplete="name"></label>
    <label>Rating <select name="rating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></label>
    <label>Comment <textarea name="comment" required maxlength="500"></textarea></label>
    <p><button class="btn" type="submit">Post Review</button></p>
  </form>
</section>` : ""}
<script>window.PRODUCT=${JSON.stringify({ id: p.id, name: p.name, slug: p.slug, price: effPrice(p), image: p.image, stock: p.stock }).replace(/</g, "\\u003c")};</script>`;
  const jsonLd = JSON.stringify([
    { "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, image: (siteUrl || "") + p.image, aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating, reviewCount: p.rating_count }, offers: { "@type": "Offer", priceCurrency: "PKR", price: effPrice(p), availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" } },
    JSON.parse(crumbLd([["/", "Home"], [p.gender === "Women" ? "/women" : "/men", p.gender], ["/product/" + p.slug, p.name]], siteUrl)),
  ]);
  return layout(s, { title: p.name, description: p.description, path: "/product/" + p.slug, body, jsonLd, siteUrl, waText: `Hello ${s.store_name}, I have a question about ${p.name}.` });
}

export const SIZE_GUIDE_TABLE = `
<div class="table-wrap"><table class="table"><thead><tr><th>Size</th><th>Chest (in)</th><th>Waist (in)</th><th>Shoulder (in)</th><th>Sleeve (in)</th></tr></thead>
<tbody>
<tr><td data-label="Size">S</td><td data-label="Chest">36–38</td><td data-label="Waist">30–32</td><td data-label="Shoulder">17</td><td data-label="Sleeve">24</td></tr>
<tr><td data-label="Size">M</td><td data-label="Chest">38–40</td><td data-label="Waist">32–34</td><td data-label="Shoulder">18</td><td data-label="Sleeve">25</td></tr>
<tr><td data-label="Size">L</td><td data-label="Chest">40–42</td><td data-label="Waist">34–36</td><td data-label="Shoulder">19</td><td data-label="Sleeve">25.5</td></tr>
<tr><td data-label="Size">XL</td><td data-label="Chest">42–44</td><td data-label="Waist">36–38</td><td data-label="Shoulder">20</td><td data-label="Sleeve">26</td></tr>
</tbody></table></div>`;
export const SIZE_GUIDE = SIZE_GUIDE_TABLE + `
<p>Between sizes? Choose the larger one — a tailor can always take a suit in. For a perfect fit, use the <a href="/custom">Custom Designing</a> service.</p>`;

export function sizeGuidePage(s, siteUrl) {
  const wa = waNumber(s.admin_whatsapp);
  const inner = `
  <p>Measure a suit that already fits you well, or measure yourself with a soft tape. Use the toggle to switch between inches and centimetres.</p>
  <div class="sg-toggle" role="group" aria-label="Units">
    <button class="btn small" type="button" id="unit-in" aria-pressed="true">Inches</button>
    <button class="btn small ghost" type="button" id="unit-cm" aria-pressed="false">Centimetres</button>
  </div>
  <div id="sg-tables">${SIZE_GUIDE_TABLE}</div>
  <h2 style="margin-top:2rem">How to measure</h2>
  <ol>
    <li><strong>Chest</strong> — around the fullest part of your chest, under the arms.</li>
    <li><strong>Waist</strong> — around your natural waistline, where your trousers sit.</li>
    <li><strong>Hips</strong> — around the fullest part of your hips.</li>
    <li><strong>Shoulder</strong> — from one shoulder bone to the other, across the back.</li>
    <li><strong>Sleeve</strong> — from the shoulder bone down to your wrist.</li>
    <li><strong>Shirt / Kurta length</strong> — from the shoulder down to where you want the hem.</li>
    <li><strong>Shalwar / Trouser length</strong> — from the waist to the ankle; <strong>Trouser waist</strong> — around the waist where the trouser sits.</li>
    <li><strong>Thigh, Knee, Cuff, Neck</strong> — around each point, snug but not tight.</li>
  </ol>
  <p>Send these numbers with a <a href="/custom">Custom Designing</a> request and the suit is stitched to them.
  ${wa ? ` Stuck? <a href="https://wa.me/${wa}?text=${encodeURIComponent(`Hello ${s.store_name}, I need help with sizing.`)}" target="_blank" rel="noopener">Ask us on WhatsApp</a> — we reply with measuring help.` : ""}</p>`;
  return layout(s, { title: "Size Guide", path: "/size-guide", body: `<div class="wrap">${crumbs([["/", "Home"], ["/size-guide", "Size Guide"]])}<div class="page-head"><h1>Size Guide</h1></div><div class="section" style="padding:.6rem 0 3.5rem"><div class="prose">${inner}</div></div></div>`, siteUrl });
}

export function customPage(s, designs, chosenDesign, siteUrl, studio = {}) {
  const qualities = studio.qualities || [];
  const catalogue = studio.catalogue || [];
  const designOptions = studio.designOptions || {};
  const detailField = (g) => "detail_" + g.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const body = `
<div class="wrap">${crumbs([["/", "Home"], ["/custom", "Custom Designing"]])}
<div class="page-head"><h1>Custom Designing</h1>
<p>Design your suit in the Self-Made Design Studio, or pick one of our ready designs below. Your design and measurements go straight to our tailoring inbox, and we confirm fabric and price with you before stitching.</p></div>
${chosenDesign ? `<div class="chosen-design"><img src="${esc(chosenDesign.image)}" alt="${esc(chosenDesign.name)}" width="120" height="120"><div><strong>You are ordering this ready design:</strong> ${esc(chosenDesign.name)} — from ${pkr(chosenDesign.price)}<br><span class="fine">It is already selected in the form below and stays selected until you change it. Add your measurements and send — we stitch it for you.</span>${designThumbs(chosenDesign)}</div></div>` : ""}
${svcOn(s, "custom") ? "" : `<div class="empty-note" style="margin-top:1.2rem"><h2>Custom orders are paused</h2><p>Our tailoring studio is not taking new custom requests right now. Please browse the ready-to-wear collections, or message us on WhatsApp about a future order.</p></div>`}
<div class="custom-grid" style="margin-top:1.2rem">
  <form method="post" action="/custom" class="form" enctype="multipart/form-data" style="max-width:none" id="custom-form">${F}
  ${svcOn(s, "custom") ? "" : `<fieldset disabled style="border:0;padding:0;margin:0;min-width:0">`}
    ${chosenDesign ? `<input type="hidden" name="design_id" value="${chosenDesign.id}">` : ""}
    <label>Your name <input name="name" required maxlength="80" autocomplete="name"></label>
    <label>Phone <input name="phone" required maxlength="30" inputmode="tel" autocomplete="tel" placeholder="03XXXXXXXXX"></label>
    <label>Email (optional) <input name="email" type="email" maxlength="80" autocomplete="email"></label>
    <h3 style="font-family:Manrope,sans-serif;font-size:17px;margin:.4rem 0 0">Choose your cloth</h3>
    <p class="fine" style="margin:.2rem 0 .5rem">These are the cloths we currently have in the studio, with their prices. Pick one — or, if your cloth is not listed, choose the theme option and pick your design colour below instead.</p>
    <div class="cloth-list" role="radiogroup" aria-label="Cloth">
    ${catalogue.map((c, i) => `<label class="cloth-opt"><input type="radio" name="cloth_choice" value="${esc(c.id)}" data-amount="${Number(c.amount) || 0}" ${i === 0 ? "checked" : ""}><span class="swatch lg" style="background:${esc(c.colour)}"></span><span class="cloth-name">${esc(c.name)}${c.colour_name ? ` — ${esc(c.colour_name)}` : ""}</span><span class="cloth-amt">${pkr(c.amount)}</span></label>`).join("")}
    <label class="cloth-opt"><input type="radio" name="cloth_choice" value="theme" data-amount="0"><span class="swatch lg theme"></span><span class="cloth-name">My cloth is not listed — choose a colour from our theme</span><span class="cloth-amt">Price on confirmation</span></label>
    </div>
    <label>Stitching quality <select name="quality" id="c-quality">${qualities.map((q) => `<option value="${esc(q.name)}" data-price="${Number(q.price) || 0}">${esc(q.name)} — ${pkr(q.price)}</option>`).join("")}</select></label>
    <label>Style <select name="style"><option>2-Piece</option><option>3-Piece</option><option>Sherwani</option><option>Prince Coat</option><option>Waistcoat Only</option>${chosenDesign ? `<option selected>Ready Design: ${esc(chosenDesign.name)}</option>` : ""}</select></label>
    ${Object.entries(designOptions).map(([group, opts]) => `<label>${esc(group)} <select name="${detailField(group)}"><option value="">No preference</option>${opts.map((o) => `<option>${esc(o)}</option>`).join("")}</select></label>`).join("")}
    <div class="estimate-box" id="estimate-box" aria-live="polite">
      <p class="est-row"><span>Cloth</span><strong id="est-cloth">${catalogue.length ? pkr(catalogue[0].amount) : pkr(0)}</strong></p>
      <p class="est-row"><span>Stitching</span><strong id="est-stitch">${qualities.length ? pkr(qualities[0].price) : pkr(0)}</strong></p>
      <p class="est-row total"><span>Estimated total</span><strong id="est-total">${pkr((Number(catalogue[0]?.amount) || 0) + (Number(qualities[0]?.price) || 0))}</strong></p>
      <p class="fine" id="est-note" style="margin:.3rem 0 0">Estimate only — we confirm the final price with you before stitching.</p>
    </div>
    <h3 style="font-family:Manrope,sans-serif;font-size:17px;margin:.4rem 0 0">Self-Made Design Studio</h3>
    <label>Design colour (from our theme — used when your cloth is not listed above) <input type="color" id="d-colour" name="colour" value="#0f5132"></label>
    <label>Colour depth (opacity) <input type="range" id="d-opacity" name="opacity" min="20" max="100" value="100"> <span id="d-opacity-val">100%</span></label>
    <h3 style="font-family:Manrope,sans-serif;font-size:17px;margin:.4rem 0 0">Your measurements (inches)</h3>
    <div class="measure-grid">
    ${MEASUREMENT_FIELDS.map(([key, label]) => `<label>${label} <input name="m_${key}" inputmode="decimal" maxlength="10" placeholder="—"></label>`).join("")}
    </div>
    <label>Anything else about size or fit (optional) <textarea name="measurements" maxlength="300" placeholder="e.g. I prefer a loose fit around the waist"></textarea></label>
    <label>Reference photo 1 (optional) <input type="file" name="photo" accept="image/*"></label>
    <label>Reference photo 2 (optional) <input type="file" name="photo2" accept="image/*"></label>
    <label>Reference photo 3 (optional) <input type="file" name="photo3" accept="image/*"></label>
    <label>Notes <textarea name="notes" maxlength="500"></textarea></label>
    <p style="margin:0"><button class="btn" type="submit">${chosenDesign ? "Order This Design" : "Send Custom Request"}</button>
    <button class="btn ghost" type="button" id="d-reset">Reset Design</button></p>
  ${svcOn(s, "custom") ? "" : `</fieldset>`}
  </form>
  <script>window.CUSTOMCFG=${JSON.stringify({ cloths: Object.fromEntries(catalogue.map((c) => [c.id, Number(c.amount) || 0])), qualities: Object.fromEntries(qualities.map((q) => [q.name, Number(q.price) || 0])) }).replace(/</g, "\\u003c")};</script>
  <div class="preview-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">Live Preview</h3>
    <svg id="d-preview" viewBox="0 0 200 240" role="img" aria-label="Suit preview"><g id="d-suit"><path d="M70 30 L40 45 L30 110 L52 115 L58 70 L58 210 L88 210 L92 120 L96 210 L126 210 L126 70 L132 115 L154 110 L144 45 L114 30 L92 55 Z" fill="#0f5132"/><path d="M84 32 L92 55 L100 32 L92 44 Z" fill="#ffffff"/><path d="M88 48 L92 52 L96 48 L94 70 L92 76 L90 70 Z" fill="#c9a227"/></g></svg>
    <p id="d-summary" class="fine">Colour #0f5132 · 100%</p>
    <img src="/images/custom-fabric.webp" alt="Fabrics in the Darzi & Co studio" width="520" height="300" loading="lazy">
  </div>
</div>
<div class="section" id="ready" style="padding:2.6rem 0 3.5rem"><h2>Our Ready Designs</h2>
<p>Prefer a design our team has already created? Pick one and order it made for your measurements.</p>
${designs.length ? `<div class="grid" style="margin-top:1.2rem">${designs.map((d) => `<article class="card">
  <a class="card-img" href="/custom?design=${d.id}"><img src="${esc(d.image)}" alt="${esc(d.name)}" loading="lazy" width="600" height="630" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'"></a>
  <div class="card-body"><p class="card-cat">Ready Design</p><h3>${esc(d.name)}</h3>${designThumbs(d)}<p>${esc(d.description)}</p>
  <p class="price-row"><span class="price">${pkr(d.price)}</span></p>
  ${svcOn(s, "ready_order") ? `<div class="card-actions"><a class="btn small" href="/custom?design=${d.id}">Order This Design</a></div>` : ""}</div></article>`).join("")}</div>`
  : `<div class="empty-note"><h2>Coming soon</h2><p>Ready designs will appear here as soon as they are added from the Owner Panel.</p></div>`}
</div></div>
${chosenDesign ? `<script>try{localStorage.setItem("dz-design","${chosenDesign.id}")}catch(e){}</script>` : ""}`;
  return layout(s, { title: "Custom Designing", description: "Design your own custom suit with a live preview — colour picker, opacity and measurements — or order one of our ready designs.", path: "/custom", body, siteUrl, waText: `Hello ${s.store_name}, I want to ask about a custom design.` });
}

export function articleBodyHtml(a, titleTag = "h2") {
  const out = [];
  for (const block of String(a.body || "").split(/\n{2,}/)) {
    const t = block.trim();
    if (!t) continue;
    const fig = t.match(/^\[\[figure:([^|\]]+)\|([^\]]+)\]\]$/);
    if (fig) { out.push(`<figure class="article-fig"><img src="${esc(fig[1].trim())}" alt="${esc(fig[2].trim())}" loading="lazy" width="900" height="700"><figcaption>${esc(fig[2].trim())}</figcaption></figure>`); continue; }
    if (t.startsWith("### ")) { const h = t.slice(4); out.push(`<h3 id="${esc(h.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(h)}</h3>`); continue; }
    if (t.startsWith("## ")) { const h = t.slice(3); out.push(`<h2 id="${esc(h.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(h)}</h2>`); continue; }
    const lines = t.split("\n").map((x) => x.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => l.startsWith("- "))) {
      out.push(`<ul>${lines.map((l) => `<li>${esc(l.slice(2))}</li>`).join("")}</ul>`); continue;
    }
    out.push(`<p>${lines.map((l) => esc(l).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")).join("<br>")}</p>`);
  }
  return `<article class="seo-article" itemscope itemtype="https://schema.org/Article"><${titleTag} itemprop="headline">${esc(a.title)}</${titleTag}>${out.join("")}</article>`;
}
const readMins = (a) => Math.max(1, Math.round(String(a.body || "").split(/\s+/).length / 200));
const articleCover = (a) => {
  const m = String(a.body || "").match(/\[\[figure:([^|\]]+)\|/);
  return m ? m[1].trim() : "/images/designer-board.jpg";
};

export function articlesPage(s, articles, siteUrl) {
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/articles", "Articles"]])}
  <div class="page-head"><h1>Articles</h1><p>Guides on sizing, fabrics, styling and suit care — written by our own tailoring team.</p></div>
  <div class="section" style="padding:1.2rem 0 3.5rem">
  ${articles.length ? `<div class="articles-grid">${articles.map((a) => `<article class="article-card">
    <a href="/articles/${esc(a.slug)}"><img src="${esc(articleCover(a))}" alt="${esc(a.title)}" loading="lazy" width="640" height="400" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'"></a>
    <div class="card-body"><p class="card-cat">Guide</p><h3><a href="/articles/${esc(a.slug)}" style="color:var(--ink);text-decoration:none">${esc(a.title)}</a></h3>
    <p>${esc(a.excerpt)}</p>
    <p class="article-meta">${esc(String(a.created_at).slice(0, 10))} · ${readMins(a)} min read</p>
    <div class="card-actions"><a class="btn small ghost" href="/articles/${esc(a.slug)}">Read Article</a></div></div></article>`).join("")}</div>`
  : `<div class="empty-note"><h2>Coming soon</h2><p>Our first guides are being written. Please check back shortly.</p></div>`}
  </div></div>`;
  return layout(s, { title: "Articles", path: "/articles", body, siteUrl });
}
export function articlePage(s, a, related = [], siteUrl) {
  const heads = [...String(a.body || "").matchAll(/^### (.+)$/gm)].map((m) => m[1]);
  const toc = heads.length >= 3 ? `<nav class="toc" aria-label="Table of contents"><strong>In this guide</strong>${heads.map((h) => `<a href="#${esc(h.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(h)}</a>`).join("")}</nav>` : "";
  const shareUrl = (siteUrl || "") + "/articles/" + a.slug;
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/articles", "Articles"], ["/articles/" + a.slug, a.title]])}
  <div class="section" style="padding:1.4rem 0 3rem"><p class="article-meta">By ${esc(s.store_name)} · ${esc(String(a.created_at).slice(0, 10))} · ${readMins(a)} min read</p>
  ${toc}${articleBodyHtml(a, "h1")}
  ${s.adsense_code ? `<div class="ad-slot" role="complementary" aria-label="Advertisement">Advertisement</div>` : ""}
  <p class="share">Share this guide:
    <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener">Facebook</a> ·
    <a href="https://wa.me/?text=${encodeURIComponent(a.title + " " + shareUrl)}" target="_blank" rel="noopener">WhatsApp</a> ·
    <a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(a.title)}&url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener">X</a></p>
  <p><a href="/articles">← All articles</a></p>
  ${related.length ? `<h2 style="margin-top:2.2rem">Related Articles</h2><div class="articles-grid" style="margin-top:1rem">${related.map((r) => `<article class="article-card"><a href="/articles/${esc(r.slug)}"><img src="${esc(articleCover(r))}" alt="${esc(r.title)}" loading="lazy" width="640" height="400"></a><div class="card-body"><h3><a href="/articles/${esc(r.slug)}" style="color:var(--ink);text-decoration:none">${esc(r.title)}</a></h3><p class="article-meta">${readMins(r)} min read</p></div></article>`).join("")}</div>` : ""}
  </div></div>`;
  const jsonLd = JSON.stringify([
    { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt, datePublished: a.created_at, author: { "@type": "Organization", name: s.store_name } },
    JSON.parse(crumbLd([["/", "Home"], ["/articles", "Articles"], ["/articles/" + a.slug, a.title]], siteUrl)),
  ]);
  return layout(s, { title: a.title, description: a.excerpt, path: "/articles/" + a.slug, body, jsonLd, siteUrl, adsense: true });
}

export function trackPage(s, order, code, phone = "", siteUrl) {
  const wa = waNumber(s.admin_whatsapp);
  let result = "";
  if (code && !order) result = `<p class="error" role="alert" style="margin-top:1rem">No order found for that code and phone number together. Please check both and try again — for your privacy, an order is only shown when the code AND the phone number used in the order both match.</p>`;
  if (order) {
    const items = JSON.parse(order.items || "[]");
    const steps = ["New", "Confirmed", "Stitched / Packed", "Shipped", "Delivered"];
    const idx = steps.indexOf(order.status);
    const special = order.status === "Cancelled" || order.status === "Returned";
    const timeline = special
      ? (order.status === "Cancelled"
        ? `<p class="error" style="margin-top:1rem">This order was cancelled. Please contact us on WhatsApp if you have questions.</p>`
        : `<p style="margin-top:1rem"><span class="status-badge st-returned">Returned</span> This order was returned. Your refund / exchange is handled by our team — contact us on WhatsApp for help.</p>`)
      : `<ol class="timeline">${steps.map((st, i) => `<li class="${i < idx ? "done" : i === idx ? "done now" : ""}">${i < idx ? "✓ " : ""}${st}</li>`).join("")}</ol>
         <p class="fine">Last updated: ${esc(String(order.created_at).slice(0, 16))}. Status: <strong style="color:var(--ink)">${esc(order.status)}</strong></p>`;
    result = `<h2 style="margin-top:1.4rem">Order ${esc(order.code)}</h2>${timeline}
    <ul>${items.map((i) => `<li>${esc(i.name)} (${esc(i.size)} / ${esc(i.fit)}) × ${i.qty} — ${pkr(i.price * i.qty)}</li>`).join("")}</ul>
    <p>Payment: ${esc(order.payment)}${order.payment_status ? ` (${esc(order.payment_status)})` : ""} · Total: <strong style="color:var(--ink)">${pkr(order.total)}</strong></p>
    <p><a class="btn ghost" href="/order/${esc(order.code)}/invoice">View / Download Bill</a></p>
    ${wa ? `<p><a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hello ${s.store_name}, I need help with my order ${order.code}.`)}">${waSvg(18)}&nbsp;Ask about this order on WhatsApp</a></p>` : ""}`;
  }
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/track", "Track Order"]])}
  <div class="track-wrap"><div class="page-head" style="text-align:center"><h1>Track Order</h1><p>Enter your order code and the phone number you ordered with to see exactly where your suit is.</p></div>
  <div class="track-card"><form method="get" action="/track" class="form" style="max-width:none">
    <label>Order code <input name="code" required value="${esc(code || "")}" placeholder="DZ-XXXXXX-XXXXXX" autocomplete="off"></label>
    <label>Phone number used in the order <input name="phone" required value="${esc(phone || "")}" placeholder="03XXXXXXXXX" inputmode="tel" autocomplete="tel"></label>
    <button class="btn" type="submit">Track My Order</button></form>
    <p class="fine">Your order code is on your confirmation page and in the message we sent you. Both details must match — this keeps your order private.</p>
    ${result}</div></div></div>`;
  return layout(s, { title: "Track Order", path: "/track", body, siteUrl });
}

export function invoicePage(s, o, siteUrl) {
  const items = JSON.parse(o.items || "[]");
  const itemsTotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const deliveryTotal = items.reduce((a, i) => a + (Number(i.delivery_charge) || 0), 0) + (Number(o.delivery_charge) || 0);
  const rows = items.map((i) => `<tr><td>${esc(i.name)}<br><span class="fine">${esc(i.size)} / ${esc(i.fit)}</span></td><td style="text-align:center">${i.qty}</td><td style="text-align:right">${pkr(i.price)}</td><td style="text-align:right">${pkr(i.price * i.qty)}</td></tr>`).join("");
  const body = `<div class="wrap invoice-wrap">
  <div class="invoice-head"><div><p class="logo-word" style="font-size:30px">${esc(s.store_name)}</p>
  <p class="fine" style="margin:.2rem 0 0">${esc(s.address || "")}${s.phone ? `<br>${esc(s.phone)}` : ""}${s.email ? `<br>${esc(s.email)}` : ""}</p></div>
  <div class="invoice-meta"><h1 style="margin:0">Bill / Invoice</h1>
  <p style="margin:.3rem 0 0">Order code: <strong>${esc(o.code)}</strong><br>Date: ${esc(String(o.created_at).slice(0, 10))}${o.source === "offline" ? `<br>Offline order (taken in store / by phone)` : ""}</p></div></div>
  <h2 style="font-size:17px;margin-top:1.6rem">Customer</h2>
  <p style="margin:.2rem 0">${esc(o.customer)}<br>${esc(o.phone)}<br>${esc(o.address)}</p>
  <div class="table-wrap"><table class="table invoice-table"><thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Price</th><th style="text-align:right">Amount</th></tr></thead>
  <tbody>${rows}</tbody></table></div>
  <table class="invoice-totals">
    <tr><td>Items total</td><td style="text-align:right">${pkr(itemsTotal)}</td></tr>
    <tr><td>Delivery</td><td style="text-align:right">${deliveryTotal ? pkr(deliveryTotal) : "FREE"}</td></tr>
    ${o.discount_amount ? `<tr><td>Discount${o.discount_code ? " (" + esc(o.discount_code) + ")" : ""}</td><td style="text-align:right">− ${pkr(o.discount_amount)}</td></tr>` : ""}
    <tr class="grand"><td>Total</td><td style="text-align:right">${pkr(o.total)}</td></tr>
  </table>
  <p style="margin-top:1.2rem">Payment method: <strong>${esc(o.payment)}</strong><br>Payment status: <strong>${esc(o.payment_status || "—")}</strong>${o.payment_tid ? `<br>Transaction ID: ${esc(o.payment_tid)}` : ""}<br>Order status: <strong>${esc(o.status)}</strong></p>
  <p class="fine">Thank you for shopping at ${esc(s.store_name)}. Keep this bill and your order code safe — you can follow your order any time on the Track Order page.</p>
  <p class="no-print"><button class="btn" type="button" onclick="window.print()">Download / Print Bill</button> <a class="btn ghost" href="/track?code=${esc(o.code)}">Track This Order</a></p>
  </div>`;
  return layout(s, { title: "Bill — " + o.code, path: "/order/" + o.code + "/invoice", body, siteUrl });
}

export function simplePage(s, title, inner, path, siteUrl) {
  return layout(s, { title, path, body: `<div class="wrap">${crumbs([["/", "Home"], [path, title]])}<div class="page-head"><h1>${esc(title)}</h1></div><div class="section" style="padding:.6rem 0 3.5rem"><div class="prose">${inner}</div></div></div>`, siteUrl });
}

export function notFoundPage(s, path, siteUrl) {
  const body = `<div class="wrap center" style="padding:4rem 16px 5rem">
  <p class="big-404" aria-hidden="true">404</p>
  <h1>Page Not Found</h1>
  <p style="margin:0 auto 1.4rem">The page you are looking for does not exist, or the suit may have been removed. Try one of these instead:</p>
  <p><a class="btn" href="/">Go to Home</a> <a class="btn ghost" href="/search">Search Suits</a> <a class="btn ghost" href="/track">Track an Order</a></p>
  </div>`;
  return layout(s, { title: "Page Not Found", path, body, siteUrl });
}

export function installPage(s, siteUrl) {
  const body = `<div class="wrap center" style="padding:3rem 16px 4rem">
  <img src="/icons/icon-192.png" alt="${esc(s.store_name)} app icon" width="96" height="96">
  <h1>Install the ${esc(s.store_name)} App</h1>
  <p style="margin:0 auto 1.2rem">Install our app for faster shopping — it works offline and takes almost no space.</p>
  <p><button class="btn" id="install-btn" type="button">Install the App</button></p>
  <p class="fine" id="install-hint">If the button does nothing, open your browser menu (⋮) and choose “Install app” / “Add to Home screen”.</p>
  </div>`;
  return layout(s, { title: "Install the App", path: "/install", body, siteUrl });
}

export function bagPage(s, siteUrl) {
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/bag", "Your Bag"]])}
  <div class="page-head"><h1>Your Bag</h1></div>
  <ol class="steps"><li class="done">✓ Bag</li><li>Customer Details</li><li>Payment</li><li>Confirmation</li></ol>
  <div class="bag-layout">
    <div id="bag-items" aria-live="polite"><div class="skeleton"></div><div class="skeleton" style="margin-top:.7rem"></div></div>
    <aside class="summary-box" aria-label="Order summary">
      <h3 style="font-family:Manrope,sans-serif;font-size:17px;margin-top:0">Order Summary</h3>
      <table>
        <tr><td>Subtotal</td><td id="co-subtotal">PKR.0</td></tr>
        <tr><td>Delivery</td><td id="co-delivery">PKR.0</td></tr>
        <tr><td>Discount</td><td id="co-discount">PKR.0</td></tr>
        <tr class="grand"><td>Total</td><td id="co-total">PKR.0</td></tr>
      </table>
      <div class="coupon-row"><input id="co-code" placeholder="Discount code (try WELCOME10)" aria-label="Discount code"><button class="btn small ghost" id="co-apply" type="button">Apply</button></div>
      <p id="co-msg" class="fine" role="status"></p>
      <p class="fine">Suits marked FREE delivery are charged PKR.0; for other suits the delivery charge written on the suit is added once per suit in your bag.</p>
      <a class="btn" href="/checkout" id="to-checkout" style="width:100%">Proceed to Checkout</a>
      <p style="margin:.7rem 0 0"><a href="/">← Continue Shopping</a></p>
    </aside>
  </div></div>`;
  return layout(s, { title: "Your Bag", path: "/bag", body, siteUrl });
}

export function checkoutPage(s, siteUrl) {
  const jOn = jazzTidFlow(s), eOn = easyTidFlow(s), cardOn = cardGatewayOn(s);
  // Service toggles (Owner → Payments): a method that is OFF never appears.
  const payOpts = [
    ...(svcOn(s, "cod") ? [["Cash on Delivery", "Pay at your doorstep when the suit arrives"]] : []),
    ...(svcOn(s, "card") && cardOn ? [["Debit / Credit Card", `Pay securely by card via ${esc(s.pay_card_provider || "our payment partner")} — after placing the order you complete the card payment with them.`]] : []),
    ...(svcOn(s, "bank") ? [["Bank Transfer", "Recorded at checkout — we share bank details on the confirmation call."]] : []),
    ...(svcOn(s, "jazzcash") ? [["JazzCash", jOn ? `Send the total to our JazzCash account (${esc(s.pay_jazzcash_title || "")} — ${esc(s.pay_jazzcash_number)}) and enter the Transaction ID below.` : "Recorded at checkout — our team calls to confirm your JazzCash payment."]] : []),
    ...(svcOn(s, "easypaisa") ? [["EasyPaisa", eOn ? `Send the total to our EasyPaisa account (${esc(s.pay_easypaisa_title || "")} — ${esc(s.pay_easypaisa_number)}) and enter the Transaction ID below.` : "Recorded at checkout — our team calls to confirm your EasyPaisa payment."]] : []),
  ];
  if (!payOpts.length) {
    const wa = waNumber(floatNumber(s));
    const notice = `<div class="wrap">${crumbs([["/", "Home"], ["/checkout", "Checkout"]])}
  <div class="page-head"><h1>Checkout</h1></div>
  <div class="empty-note" style="margin-bottom:3.5rem"><h2>Ordering by phone / WhatsApp</h2>
  <p>Online payment methods are switched off at the moment. Please contact us on WhatsApp to place your order — we will take your order and arrange delivery with you directly.</p>
  ${wa ? `<p><a class="btn" href="https://wa.me/${wa}" target="_blank" rel="noopener">Order on WhatsApp</a></p>` : `<p>Please use the <a href="/contact">Contact page</a> to reach us.</p>`}
  </div></div>`;
    return layout(s, { title: "Checkout", path: "/checkout", body: notice, siteUrl });
  }
  const payCfg = {
    jazzcash: jOn ? { title: s.pay_jazzcash_title || "", number: s.pay_jazzcash_number || "" } : null,
    easypaisa: eOn ? { title: s.pay_easypaisa_title || "", number: s.pay_easypaisa_number || "" } : null,
  };
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/checkout", "Checkout"]])}
  <div class="page-head"><h1>Checkout</h1></div>
  <ol class="steps"><li class="done">✓ Bag</li><li class="now">Customer Details</li><li>Payment</li><li>Confirmation</li></ol>
  <p id="co-error" class="error" role="alert"></p>
  <div class="checkout-grid">
    <form id="checkout-form" novalidate>
      <div class="form-section"><h3>Contact Information</h3><div class="form" style="max-width:none">
        <label>Full name <input name="customer" required maxlength="80" autocomplete="name"></label>
        <div class="two-col">
          <label>Mobile number <input name="phone" required maxlength="16" inputmode="tel" autocomplete="tel" placeholder="03XXXXXXXXX"><span class="field-error" id="phone-error" hidden></span></label>
          <label>Alternate number (optional) <input name="phone2" maxlength="16" inputmode="tel" autocomplete="tel" placeholder="03XXXXXXXXX"></label>
        </div>
        <label>Email (optional) <input name="email" type="email" maxlength="80" autocomplete="email"></label>
      </div></div>
      <div class="form-section"><h3>Delivery Address</h3><div class="form" style="max-width:none">
        <label>Full address <textarea name="address" required maxlength="240" autocomplete="street-address" placeholder="House, street, area"></textarea></label>
        <div class="two-col">
          <label>City <input name="city" required maxlength="60" autocomplete="address-level2"></label>
          <label>Postal code (optional) <input name="postal" maxlength="10" inputmode="numeric" autocomplete="postal-code"></label>
        </div>
        <label>Order notes (optional) <textarea name="notes" maxlength="300" placeholder="Anything our team should know — a size note, a delivery instruction…"></textarea></label>
      </div></div>
      <div class="form-section"><h3>Payment Method</h3>
        <div class="pay-options" role="radiogroup" aria-label="Payment method">
          ${payOpts.map(([v, sub], i) => `<label class="pay-opt${i === 0 ? " sel" : ""}"><input type="radio" name="payment" value="${v}" ${i === 0 ? "checked" : ""}><span><span class="t">${v}</span><br><span class="s">${sub}</span></span></label>`).join("")}
        </div>
        <div class="tid-box" id="tid-box" hidden>
          <p id="tid-text" style="margin:.2rem 0 .6rem"></p>
          <label>Transaction ID (TID) <input name="tid" id="tid-input" maxlength="20" autocomplete="off" placeholder="e.g. 12345678901"><span class="field-error" id="tid-error" hidden></span></label>
          <p class="fine" style="margin:.4rem 0 0">Open your JazzCash / EasyPaisa app, send the order total to the account above, then type the Transaction ID from that payment here. Your order is confirmed after we verify the payment.</p>
        </div>
      </div>
      <button class="btn" type="submit" id="place-order" style="width:100%">Place Order</button>
      <p class="fine">By placing this order you agree to the <a href="/terms">Terms &amp; Conditions</a>. We call your mobile number to confirm before stitching or dispatch.</p>
    </form>
    <aside class="summary-box" aria-label="Order summary">
      <h3 style="font-family:Manrope,sans-serif;font-size:17px;margin-top:0">Your Order</h3>
      <div id="bag-items" aria-live="polite"><div class="skeleton"></div></div>
      <table>
        <tr><td>Subtotal</td><td id="co-subtotal">PKR.0</td></tr>
        <tr><td>Delivery</td><td id="co-delivery">PKR.0</td></tr>
        <tr><td>Discount <span id="co-code-name"></span></td><td id="co-discount">PKR.0</td></tr>
        <tr class="grand"><td>Total</td><td id="co-total">PKR.0</td></tr>
      </table>
      <p id="co-msg" class="fine" role="status"></p>
      <p class="fine"><a href="/bag">← Back to Bag to change items or use a discount code</a></p>
    </aside>
  </div></div>
  <script>window.PAYCFG=${JSON.stringify(payCfg).replace(/</g, "\\u003c")};</script>`;
  return layout(s, { title: "Checkout", path: "/checkout", body, siteUrl });
}

export function wishlistPage(s, siteUrl) {
  const body = `<div class="wrap">${crumbs([["/", "Home"], ["/wishlist", "Wishlist"]])}
  <div class="page-head"><h1>Wishlist</h1></div>
  <div class="section" style="padding:1rem 0 3.5rem"><div class="grid" id="wish-grid"></div>
  <div id="wish-empty" class="empty-note"><h3>Your wishlist is empty</h3><p>Tap the ♥ on any suit to save it here for later.</p><a class="btn ghost" href="/">Browse Suits</a></div></div></div>
  <script>window.WISHLIST_PAGE=true;</script>`;
  return layout(s, { title: "Wishlist", path: "/wishlist", body, siteUrl });
}
