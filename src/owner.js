import { esc, rs, effPrice } from "./render.js";
import { waNumber } from "./whatsapp.js";

// CSRF hidden field — server replaces __CSRF__ with the session token.
const F = '<input type="hidden" name="_csrf" value="__CSRF__">';
const NAV_MAIN = [
  ["/owner", "Dashboard"], ["/owner/suits", "Suits"], ["/owner/designs", "Ready Designs"],
  ["/owner/orders", "Orders"], ["/owner/inbox", "Custom Inbox"],
];
const NAV_MONEY = [
  ["/owner/accounts", "Accounts"], ["/owner/analytics", "Analytics"],
];
const NAV_STORE = [
  ["/owner/codes", "Discounts"], ["/owner/design", "Design & Colours"], ["/owner/payments", "Payments"],
  ["/owner/whatsapp", "WhatsApp & Security"], ["/owner/social", "Social Media"], ["/owner/backup", "Backup"],
];
const navLinks = (list) => list.map(([h, l]) => `<a href="${h}">${l}</a>`).join("");
const shell = (title, inner) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} — Owner Panel</title>
<meta name="robots" content="noindex"><meta name="csrf-token" content="__CSRF__"><link rel="stylesheet" href="/style.css"></head>
<body class="owner"><div class="owner-shell">
<aside class="owner-side" id="owner-side">
  <a class="logo" href="/owner">Darzi &amp; Co.<small style="display:block;font-size:11px;letter-spacing:.12em;color:var(--muted)">OWNER PANEL</small></a>
  <div class="side-label">Main</div>
  ${navLinks(NAV_MAIN)}
  <div class="side-sep"></div><div class="side-label">Money &amp; Reports</div>
  ${navLinks(NAV_MONEY)}
  <div class="side-sep"></div><div class="side-label">Store</div>
  ${navLinks(NAV_STORE)}
  <div class="side-sep"></div>
  <a href="/" target="_blank" rel="noopener">View Store ↗</a>
  <a href="/owner/logout">Log out</a>
</aside>
<div class="owner-main">
  <div class="owner-top"><button class="icon-btn owner-menu-btn" id="owner-menu-btn" type="button" aria-label="Open panel menu">☰</button>
  <strong style="color:var(--ink)">${esc(title)}</strong><span class="who">Owner · <a href="/owner/logout">Log out</a></span></div>
  <main class="owner-content">${inner}</main>
</div></div>
<div class="modal-backdrop" id="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="cm-title">
  <div class="modal"><h3 id="cm-title">Are you sure?</h3><p id="cm-text">This action cannot be undone.</p>
  <div class="modal-actions"><button class="btn ghost" type="button" id="cm-cancel">Cancel</button>
  <button class="btn danger" type="button" id="cm-ok">Yes, continue</button></div></div>
</div>
<div id="toast-region" aria-live="polite"></div>
<script>
(function(){
  // Active sidebar link
  var p = location.pathname;
  document.querySelectorAll(".owner-side a").forEach(function(a){
    if (a.getAttribute("href") === p || (p.startsWith(a.getAttribute("href") + "/") && a.getAttribute("href") !== "/owner")) a.setAttribute("aria-current","page");
  });
  // Mobile drawer
  var side = document.getElementById("owner-side"), btn = document.getElementById("owner-menu-btn");
  btn && btn.addEventListener("click", function(){ side.classList.toggle("open"); });
  document.addEventListener("keydown", function(e){ if (e.key === "Escape") side.classList.remove("open"); });
  // Toast from ?saved=1
  var q = new URLSearchParams(location.search);
  if (q.get("saved")) {
    var t = document.createElement("div"); t.className = "toast success"; t.textContent = "Saved successfully.";
    document.getElementById("toast-region").appendChild(t);
    setTimeout(function(){ t.remove(); }, 4000);
  }
  // Confirm modal for destructive forms
  var modal = document.getElementById("confirm-modal"), pendingForm = null;
  document.querySelectorAll("form[data-confirm]").forEach(function(f){
    f.addEventListener("submit", function(e){
      if (f.dataset.confirmed) return;
      e.preventDefault(); pendingForm = f;
      document.getElementById("cm-text").textContent = f.dataset.confirm;
      modal.classList.add("open");
    });
  });
  document.getElementById("cm-cancel").addEventListener("click", function(){ modal.classList.remove("open"); pendingForm = null; });
  document.getElementById("cm-ok").addEventListener("click", function(){
    if (pendingForm) { pendingForm.dataset.confirmed = "1"; pendingForm.submit(); }
    modal.classList.remove("open");
  });
  modal.addEventListener("click", function(e){ if (e.target === modal) modal.classList.remove("open"); });
  // Unsaved-changes warning on long forms
  document.querySelectorAll("form[data-warn]").forEach(function(f){
    var dirty = false;
    f.addEventListener("input", function(){ dirty = true; });
    f.addEventListener("submit", function(){ dirty = false; });
    addEventListener("beforeunload", function(e){ if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  });
})();
</script>
</body></html>`;

export function loginPage(error = "", { defaultPw = false } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Owner Login</title><meta name="robots" content="noindex"><meta name="csrf-token" content="__CSRF__"><link rel="stylesheet" href="/style.css"></head>
<body class="owner"><div class="auth-wrap">
<main class="auth-card"><p class="auth-logo">Darzi &amp; Co.</p><p class="auth-sub">OWNER PANEL</p>
<h2 style="font-size:20px;text-align:center">Owner Login</h2>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
${defaultPw ? `<p class="ok-note"><strong>Local mode:</strong> you are still using the default password <code>change-me-now</code>. Set OWNER_PASSWORD on your hosting before going live.</p>` : ""}
<form method="post" action="/owner/login" class="form" style="max-width:none">${F}${F}
<label>Password <span class="pw-wrap"><input type="password" name="password" id="pw" required autocomplete="current-password"><button class="pw-toggle" type="button" id="pw-toggle" aria-label="Show or hide password">Show</button></span></label>
<button class="btn" type="submit" style="width:100%">Log in</button></form>
<p class="fine">Too many wrong attempts locks login for 10 minutes. If you saved an admin WhatsApp number, a 6-digit code is asked next (two-factor). Use HTTPS on your live site so the password travels encrypted.</p>
</main></div>
<script>document.getElementById("pw-toggle").addEventListener("click",function(){var i=document.getElementById("pw");var show=i.type==="password";i.type=show?"text":"password";this.textContent=show?"Hide":"Show";});</script>
</body></html>`;
}

export function verifyPage({ error = "", localCode = "", cloudSent = false, attemptsLeft = null } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verify Login — Owner Panel</title><meta name="robots" content="noindex"><meta name="csrf-token" content="__CSRF__"><link rel="stylesheet" href="/style.css"></head>
<body class="owner"><div class="auth-wrap">
<main class="auth-card"><p class="auth-logo">Darzi &amp; Co.</p><p class="auth-sub">OWNER PANEL</p>
<h2 style="font-size:20px;text-align:center">Two-Factor Verification</h2>
<p>Your password was correct. Enter the 6-digit code for this login.</p>
${cloudSent ? `<p class="ok-note">A code was sent to your admin WhatsApp number. It expires in <strong>10 minutes</strong>.</p>`
  : `<p class="ok-note"><strong>Local mode:</strong> WhatsApp Cloud API is not configured on this server, so your code is shown here instead of being sent: <strong style="font-size:1.35rem">${esc(localCode)}</strong><br><span class="fine">Anyone who can see this screen could use the code — only use local mode on your own computer. On your live server, set WHATSAPP_TOKEN and WHATSAPP_PHONE_ID and the code arrives on WhatsApp.</span></p>`}
${attemptsLeft !== null ? `<p class="fine">Attempts remaining: ${attemptsLeft} of 5 · Code lifetime: 10 minutes</p>` : ""}
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
<form method="post" action="/owner/verify" class="form" style="max-width:none">${F}${F}
<label>6-digit code <input name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
<button class="btn" type="submit" style="width:100%">Verify &amp; Open Panel</button></form>
<p class="fine">No resend button: if the code expires, <a href="/owner/login">log in again</a> to get a fresh one.</p>
</main></div></body></html>`;
}

const statCard = (icon, val, label, neg = false) => `<div class="stat${neg ? " neg" : ""}"><span class="ic" aria-hidden="true">${icon}</span><strong>${val}</strong><span>${label}</span></div>`;
export function dashboard(d) {
  const max = Math.max(1, ...d.days.map((x) => x.views));
  const pts = d.days.map((x, i) => `${(i / Math.max(1, d.days.length - 1)) * 100},${100 - (x.views / max) * 88}`).join(" ");
  return shell("Dashboard", `<h1>Dashboard</h1>
  <div class="stats">
    ${statCard("👁", d.todayViews, "Visitors today")}
    ${statCard("🧾", d.orders, "Total orders")}
    ${statCard("⏳", d.newOrders, "Pending (new) orders")}
    ${statCard("💰", rs(d.revenue), "Revenue (delivered)")}
    ${statCard("📈", rs(d.profit), "Gross profit (delivered)", d.profit < 0)}
    ${statCard("⚠", d.lowStock, "Low-stock suits")}
    ${statCard("↩", d.returns, "Returns")}
    ${statCard("✂", d.customNew, "New custom requests")}
    ${statCard("🔍", d.missCount, "Searched-but-not-found terms")}
  </div>
  ${d.pendingAlerts.length ? `<div class="chart-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">WhatsApp order alerts waiting</h3>
  <p>These orders arrived while WhatsApp Cloud API was not sending automatically. Tap a button to send the alert to your admin number now:</p>
  ${d.pendingAlerts.map((a) => `<p><a class="btn small" target="_blank" rel="noopener" href="${esc(a.link)}">Send alert for ${esc(a.order_code)} to ${esc(a.number || "admin number")} on WhatsApp</a></p>`).join("")}</div>` : ""}
  <div class="chart-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">Visitors — last 14 days</h3>
  ${d.days.length ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:130px" role="img" aria-label="Visitor chart"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
  <p class="fine">${d.days.map((x) => `${esc(x.day.slice(5))}: ${x.views}`).join(" · ")}</p>` : `<p class="fine">No visits recorded yet — the chart appears once customers start browsing.</p>`}</div>
  <div class="chart-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">Top suits (by orders)</h3>
  ${d.top.length ? d.top.map((t) => `<div class="bar-row"><span>${esc(t.name)}</span><span class="bar-track"><span class="bar-fill" style="display:block;width:${Math.round(t.qty / Math.max(1, d.top[0].qty) * 100)}%"></span></span><span>${t.qty}</span></div>`).join("") : `<p class="fine">No orders yet.</p>`}</div>
  <div class="chart-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">Recent orders</h3>
  ${d.recent.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>
  ${d.recent.map((o) => `<tr><td data-label="Code">${esc(o.code)}</td><td data-label="Customer">${esc(o.customer)}</td><td data-label="Total">${rs(o.total)}</td><td data-label="Status">${statusBadge(o.status)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="fine">No orders yet.</p>`}</div>
  <div class="chart-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">Low stock</h3>
  ${d.lowStockList.length ? `<ul class="checklist">${d.lowStockList.map((p) => `<li>⚠ <a href="/owner/suits/${p.id}">${esc(p.name)}</a> — ${p.stock} left</li>`).join("")}</ul>` : `<p class="fine">Nothing is low on stock.</p>`}
  <h3 style="font-family:Manrope,sans-serif;font-size:17px;margin-top:1.2rem">Quick actions</h3>
  <p><a class="btn small" href="/owner/suits/new">+ Add a Suit</a> <a class="btn small ghost" href="/" target="_blank" rel="noopener">View Store</a> <a class="btn small ghost" href="/owner/backup">Download Backup</a></p></div>
  <div class="chart-box"><h3 style="font-family:Manrope,sans-serif;font-size:17px">Go Live checklist</h3><ul class="checklist">
    <li>${d.contactSet ? "✅" : "⬜"} Contact details added (Design &amp; Colours)</li>
    <li>${d.whatsappSet ? "✅" : "⬜"} Admin WhatsApp number saved — order alerts + two-factor login (WhatsApp &amp; Security)</li>
    <li>${d.passwordChanged ? "✅" : "⬜"} Owner password changed from the default</li>
    <li>${d.siteUrlSet ? "✅" : "⬜"} SITE_URL set to your public website address</li>
    <li>${d.adsenseSet ? "✅" : "⬜"} AdSense code added (optional — only if you want ads)</li>
  </ul></div>`);
}

export const statusBadge = (st) => `<span class="status-badge st-${esc(String(st).toLowerCase().replace(/[^a-z]+/g, ""))}">${esc(st)}</span>`;

export function suitsPage(products, saved = false) {
  const rows = products.map((p) => `<tr data-name="${esc(p.name.toLowerCase())}" data-cat="${esc(p.category)}" data-stock="${p.stock}" data-active="${p.active}"><td data-label="Suit"><img src="${esc(p.image)}" alt="" width="44" height="44" style="object-fit:cover;border-radius:6px;vertical-align:middle" onerror="this.style.visibility='hidden'"> ${esc(p.name)}</td>
  <td data-label="Page / Season">${esc(p.gender)} · ${esc(p.season)}<br><span class="fine">${esc(p.category)}</span></td>
  <td data-label="Price">${rs(effPrice(p))}${p.sale_price > 0 && p.sale_price < p.price ? `<br><span class="fine">${Math.round((1 - p.sale_price / p.price) * 100)}% OFF</span>` : ""}</td>
  <td data-label="Stock">${p.stock}${p.stock <= 0 ? " (SOLD OUT)" : ""}</td><td data-label="Status">${p.active ? "Live" : "Hidden"}</td>
  <td data-label="Edit"><a class="btn small ghost" href="/owner/suits/${p.id}">Edit</a></td></tr>`).join("");
  return shell("Suits", `<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap"><h1>Suits</h1><a class="btn" href="/owner/suits/new">+ Add New Suit</a></div>
  <p class="fine">There is no limit — add as many suits as you like. Each suit appears only on its own page (Women / Men / Trousers / Shirts) and season tab.</p>
  <div class="filters" style="position:static;transform:none;box-shadow:none;padding:0;margin:.6rem 0 1rem">
    <input id="os-search" type="search" placeholder="Search suits…" aria-label="Search suits">
    <select id="os-cat" aria-label="Category"><option value="">All types</option>${[...new Set(products.map((p) => p.category))].map((c) => `<option>${esc(c)}</option>`).join("")}</select>
    <select id="os-stock" aria-label="Stock"><option value="">Any stock</option><option value="low">Low stock (≤3)</option><option value="out">Sold out</option></select>
    <select id="os-active" aria-label="Status"><option value="">Any status</option><option value="1">Live</option><option value="0">Hidden</option></select>
  </div>
  <div class="table-wrap"><table class="table"><thead><tr><th>Suit</th><th>Page / Season</th><th>Price</th><th>Stock</th><th>Status</th><th></th></tr></thead><tbody id="os-body">${rows}</tbody></table></div>
  <p class="fine" id="os-none" hidden>No suits match.</p>
  <script>
  (function(){var rows=[...document.querySelectorAll("#os-body tr")];
  function apply(){var q=document.getElementById("os-search").value.toLowerCase(),c=document.getElementById("os-cat").value,st=document.getElementById("os-stock").value,a=document.getElementById("os-active").value;var n=0;
  rows.forEach(function(r){var ok=(!q||r.dataset.name.includes(q))&&(!c||r.dataset.cat===c)&&(!a||r.dataset.active===a)&&(!st||(st==="low"?Number(r.dataset.stock)<=3&&Number(r.dataset.stock)>0:Number(r.dataset.stock)<=0));r.hidden=!ok;if(ok)n++;});
  document.getElementById("os-none").hidden=n>0;}
  ["os-search","os-cat","os-stock","os-active"].forEach(function(id){document.getElementById(id).addEventListener("input",apply);});})();
  </script>`);
}

const IMAGE_CHOICES = [
  "/images/women-winter.jpg", "/images/women-summer.jpg", "/images/women-winter.webp", "/images/women-summer.webp",
  "/images/men-suit.jpg", "/images/men-summer.jpg", "/images/men-kurta.webp", "/images/men-waistcoat.webp",
  "/images/trousers-shirts.webp", "/images/hero-suit.webp", "/images/custom-emerald.jpg", "/images/custom-fabric.webp",
  "/images/designer-board.jpg", "/images/designer-design.webp",
  "/images/suit-navy.svg", "/images/suit-charcoal.svg", "/images/suit-black.svg", "/images/suit-beige.svg", "/images/suit-green.svg", "/images/suit-maroon.svg",
];

export function suitForm(p = {}) {
  const v = (k, d = "") => esc(p[k] ?? d);
  let extras = [];
  try { extras = JSON.parse(p.images || "[]"); if (!Array.isArray(extras)) extras = []; } catch { extras = []; }
  const extraField = (n) => `
    <label>Photo ${n} — upload <input type="file" name="photo${n}" accept="image/*"></label>
    <label>Photo ${n} — or choose a store photo <select name="image_choice${n}"><option value="">— keep current / choose —</option>${IMAGE_CHOICES.map((u) => `<option value="${u}" ${extras[n - 2] === u ? "selected" : ""}>${u.replace("/images/", "")}</option>`).join("")}</select></label>
    <label>Photo ${n} — or paste an image address (leave blank for no photo ${n}) <input name="image${n}" value="${esc(extras[n - 2] || "")}"></label>`;
  const sel = (name, val, opts) => `<select name="${name}">${opts.map((o) => `<option ${String(val) === o ? "selected" : ""}>${o}</option>`).join("")}</select>`;
  return shell(p.id ? "Edit Suit" : "New Suit", `<h1>${p.id ? "Edit" : "New"} Suit</h1>
  <form method="post" action="/owner/suits/save" enctype="multipart/form-data" class="form" style="max-width:760px" data-warn>${F}
  ${p.id ? `<input type="hidden" name="id" value="${p.id}">` : ""}
  <fieldset><legend>Basic information</legend>
  <label>Name <input name="name" required value="${v("name")}"></label>
  <label>Description (write the delivery terms here too — e.g. "FREE delivery on this suit") <textarea name="description" rows="4">${v("description")}</textarea></label>
  <label>Colour <input name="colour" value="${v("colour")}"></label>
  <label>Card tag line (optional — a short red line above the suit's name on its card, e.g. "Bestseller" or "Wedding Season Pick"; leave empty for none) <input name="tag" value="${v("tag")}" maxlength="40"></label>
  </fieldset>
  <fieldset><legend>Pricing</legend>
  <label>Price (Rs) <input name="price" type="number" min="0" required value="${v("price", 0)}"></label>
  <label>Sale price (Rs, 0 = no sale — the % OFF badge is automatic) <input name="sale_price" type="number" min="0" value="${v("sale_price", 0)}"></label>
  <label>Cost price (Rs — used only in Accounts for profit) <input name="cost_price" type="number" min="0" value="${v("cost_price", 0)}"></label>
  </fieldset>
  <fieldset><legend>Photo</legend>
    <label>1) Upload a new photo <input type="file" name="photo" accept="image/*"></label>
    <label>2) Or choose one of the store's photos <select name="image_choice"><option value="">— keep current / choose —</option>${IMAGE_CHOICES.map((u) => `<option value="${u}" ${p.image === u ? "selected" : ""}>${u.replace("/images/", "")}</option>`).join("")}</select></label>
    <label>3) Or paste an image address <input name="image" value="${v("image", "/images/men-suit.jpg")}"></label>
    ${p.image ? `<p style="margin:0">Current photo:<br><img src="${v("image")}" alt="Current photo of ${v("name")}" width="140" height="140" style="object-fit:cover;border-radius:8px"></p>` : ""}
  </fieldset>
  <fieldset><legend>More photos — gallery (optional)</legend>
    <p class="fine" style="margin-top:0">Add up to 3 extra photos. They appear as thumbnails under the main photo on the suit's page — customers tap a thumbnail to view it. Same three choices for each: upload, pick a store photo, or paste an address.</p>
    ${extraField(2)}
    ${extraField(3)}
    ${extraField(4)}
    ${extras.length ? `<p style="margin:0">Current extra photos:<br>${extras.map((u) => `<img src="${esc(u)}" alt="" width="90" height="90" style="object-fit:cover;border-radius:8px;margin-right:.4rem">`).join("")}</p>` : ""}
  </fieldset>
  <fieldset><legend>Page, season &amp; type</legend>
  <label>Show on page ${sel("gender", p.gender || "Men", ["Women", "Men"])}</label>
  <label>Season ${sel("season", p.season || "All Season", ["Winter", "Summer", "All Season"])}</label>
  <label>Type / category <input name="category" value="${v("category", "3-Piece")}" placeholder="3-Piece, Kurta Shalwar, Trousers, Shirts…"></label>
  </fieldset>
  <fieldset><legend>Delivery</legend>
  <label>Delivery ${sel("delivery", p.delivery || "free", ["free", "paid"])}</label>
  <label>Delivery charge (Rs — only used when delivery is "paid") <input name="delivery_charge" type="number" min="0" value="${v("delivery_charge", 0)}"></label>
  </fieldset>
  <fieldset><legend>Inventory &amp; sizes</legend>
  <label>Stock <input name="stock" type="number" min="0" value="${v("stock", 0)}"></label>
  <label>Sizes (comma separated) <input name="sizes" value="${v("sizes", "S,M,L,XL")}"></label>
  </fieldset>
  <fieldset><legend>Status</legend>
  <label><input type="checkbox" name="active" value="1" ${p.active === 0 ? "" : "checked"} style="min-height:0;width:20px;height:20px"> Live on the store</label>
  </fieldset>
  <div class="save-bar"><button class="btn" type="submit">Save Suit</button><a class="btn ghost" href="/owner/suits">Cancel</a></div></form>
  ${p.id ? `<form method="post" action="/owner/suits/${p.id}/delete" data-confirm="Delete this suit permanently? This cannot be undone." style="margin-top:1rem">${F}<button class="btn danger" type="submit">Delete Suit</button></form>` : ""}`);
}

const ORDER_STATUSES = ["New", "Confirmed", "Stitched / Packed", "Shipped", "Delivered", "Returned", "Cancelled"];
export function ordersPage(orders) {
  const rows = orders.map((o) => {
    const items = JSON.parse(o.items || "[]").map((i) => `${esc(i.name)} (${esc(i.size)}/${esc(i.fit)}) ×${i.qty}`).join("<br>");
    const canMarkPaid = ["Awaiting verification", "Gateway pending", "Unpaid"].includes(o.payment_status);
    return `<tr><td data-label="Order">${esc(o.code)}${o.source === "offline" ? ` <span class="status-badge st-offline">Offline</span>` : ""}<br><span class="fine">${esc(String(o.created_at).slice(0, 16))}</span>${o.notes ? `<br><span class="fine">Note: ${esc(o.notes)}</span>` : ""}<br><a href="/order/${esc(o.code)}/invoice" target="_blank" rel="noopener">Bill / Invoice</a></td>
    <td data-label="Customer">${esc(o.customer)}<br>${esc(o.phone)}<br><span class="fine">${esc(o.address)}</span></td>
    <td data-label="Items">${items}</td><td data-label="Payment / Total">${esc(o.payment)}<br>${rs(o.total)}${o.discount_code ? `<br><span class="fine">Code: ${esc(o.discount_code)} (−${rs(o.discount_amount)})</span>` : ""}${o.payment_status ? `<br><span class="fine">Payment status: <strong>${esc(o.payment_status)}</strong></span>` : ""}${o.payment_tid ? `<br><span class="fine">TID: ${esc(o.payment_tid)}</span>` : ""}${canMarkPaid ? `<form method="post" action="/owner/orders/${o.id}/paid" style="margin-top:.4rem">${F}<button class="btn small" type="submit">Mark Paid</button></form>` : ""}</td>
    <td data-label="Status">${statusBadge(o.status)}<form method="post" action="/owner/orders/${o.id}/status" style="margin-top:.45rem;display:flex;gap:.4rem" onsubmit="return statusConfirm(this)">${F}<select name="status" aria-label="Change status for ${esc(o.code)}">
      ${ORDER_STATUSES.map((st) => `<option ${o.status === st ? "selected" : ""}>${st}</option>`).join("")}
    </select><button class="btn small" type="submit">Save</button></form>
    <span class="fine">Delivered / Returned update Accounts automatically. Customers see the same status on Track Order.</span></td></tr>`;
  }).join("");
  return shell("Orders", `<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap"><h1>Orders</h1><a class="btn" href="/owner/orders/new">+ Add Manual Order</a></div>
  <p class="fine">Use <strong>Add Manual Order</strong> for orders taken offline — in the shop, on the phone or on WhatsApp. Stock is reduced automatically and the order counts in Accounts like an online order.</p>
  <script>function statusConfirm(f){var v=f.querySelector("select").value;if(v==="Delivered"||v==="Returned"){return confirm("Mark this order as "+v+"? Accounts figures will change.");}return true;}</script>
  ${orders.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Payment / Total</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty-note"><h3>No orders yet</h3><p>Orders placed on the store will appear here.</p></div>`}`);
}

export function manualOrderPage(products, error = "") {
  const opts = products.filter((p) => p.active).map((p) => `<option value="${p.id}">${esc(p.name)} — ${rs(effPrice(p))} (stock ${p.stock})</option>`).join("");
  const catRow = `<div class="mo-row">
    <label>Suit <select name="p_id"><option value="">— choose a suit —</option>${opts}</select></label>
    <label>Size <input name="p_size" value="M" maxlength="10"></label>
    <label>Qty <input name="p_qty" type="number" min="1" max="50" value="1"></label>
    <button class="btn small ghost mo-del" type="button">Remove</button></div>`;
  const txtRow = `<div class="mo-row">
    <label>Item name <input name="t_name" maxlength="80" placeholder="e.g. Alteration / Custom waistcoat"></label>
    <label>Price (Rs) <input name="t_price" type="number" min="0" value="0"></label>
    <label>Cost (Rs) <input name="t_cost" type="number" min="0" value="0"></label>
    <label>Qty <input name="t_qty" type="number" min="1" max="50" value="1"></label>
    <button class="btn small ghost mo-del" type="button">Remove</button></div>`;
  return shell("Add Manual Order", `<h1>Add Manual Order</h1>
  <p class="fine">For orders taken offline — walk-in, phone or WhatsApp. Catalogue suits reduce stock automatically (overselling is blocked). The order gets a code starting <strong>DC-M</strong>, shows in this Orders list with an <strong>Offline</strong> badge, and counts in Accounts exactly like an online order.</p>
  ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
  <form method="post" action="/owner/orders/manual" class="form" style="max-width:820px">${F}
  <fieldset><legend>Customer</legend>
  <label>Customer name <input name="customer" required maxlength="80"></label>
  <label>Phone <input name="phone" maxlength="30" inputmode="tel" placeholder="03XXXXXXXXX"></label>
  <label>Address (optional for walk-in customers) <textarea name="address" rows="2" maxlength="300"></textarea></label>
  </fieldset>
  <fieldset><legend>Catalogue items</legend>
  <div id="mo-cat-rows">${catRow}</div>
  <p style="margin:.4rem 0 0"><button class="btn small ghost" type="button" id="mo-add-cat">+ Add another suit</button></p>
  </fieldset>
  <fieldset><legend>Custom items (not in the catalogue)</legend>
  <div id="mo-txt-rows">${txtRow}</div>
  <p style="margin:.4rem 0 0"><button class="btn small ghost" type="button" id="mo-add-txt">+ Add another custom item</button></p>
  </fieldset>
  <fieldset><legend>Charges &amp; payment</legend>
  <label>Delivery charge (Rs) <input name="delivery_charge" type="number" min="0" value="0"></label>
  <label>Discount (Rs) <input name="discount" type="number" min="0" value="0"></label>
  <label>Payment method <select name="payment"><option>Cash</option><option>JazzCash</option><option>EasyPaisa</option><option>Card</option><option>Bank</option></select></label>
  <label>Payment status <select name="payment_status"><option>Paid</option><option>Unpaid</option></select></label>
  <label>Notes (optional) <textarea name="notes" rows="2" maxlength="300"></textarea></label>
  </fieldset>
  <div class="save-bar"><button class="btn" type="submit">Save Manual Order</button><a class="btn ghost" href="/owner/orders">Cancel</a></div></form>
  <script>
  (function(){
    function wire(boxId, btnId){
      var box=document.getElementById(boxId);
      document.getElementById(btnId).addEventListener("click",function(){
        var row=box.querySelector(".mo-row").cloneNode(true);
        row.querySelectorAll("input").forEach(function(i){ if(i.type==="number") i.value=i.name.indexOf("qty")>=0?"1":"0"; else i.value=i.name.indexOf("size")>=0?"M":""; });
        var sel=row.querySelector("select"); if(sel) sel.selectedIndex=0;
        box.appendChild(row);
      });
      box.addEventListener("click",function(e){
        if(e.target.classList.contains("mo-del") && box.querySelectorAll(".mo-row").length>1) e.target.closest(".mo-row").remove();
      });
    }
    wire("mo-cat-rows","mo-add-cat"); wire("mo-txt-rows","mo-add-txt");
  })();
  </script>`);
}

export function paymentsPage(s, saved = false) {
  const cb = (name, on) => `<label><input type="checkbox" name="${name}" value="1" ${on ? "checked" : ""} style="min-height:0;width:20px;height:20px"> ON</label>`;
  return shell("Payments", `<h1>Payments</h1>
  <p class="fine">Plain settings, in plain words. JazzCash and EasyPaisa below are <strong>your own wallet accounts</strong> — the customer sends the money to your number from their app, then types the Transaction ID (TID) at checkout. You check your wallet, then press <strong>Mark Paid</strong> on the order. Nothing here moves money by itself.</p>
  <form method="post" action="/owner/payments" class="form" style="max-width:720px" data-warn>${F}
  <fieldset><legend>Payment methods on / off</legend>
  <p class="fine" style="margin-top:0">Untick a method to remove it from checkout completely. If every method is off, checkout asks the customer to order on WhatsApp instead.</p>
  ${[["cod", "Cash on Delivery"], ["card", "Debit / Credit Card (only shows when gateway keys are saved below)"], ["bank", "Bank Transfer"], ["jazzcash", "JazzCash"], ["easypaisa", "EasyPaisa"]].map(([k, label]) => `<label><input type="checkbox" name="svc_${k}" value="1" ${s["svc_" + k] !== "0" ? "checked" : ""} style="min-height:0;width:20px;height:20px"> ${label}</label>`).join("")}
  </fieldset>
  <fieldset><legend>JazzCash</legend>
  ${cb("pay_jazzcash_enabled", s.pay_jazzcash_enabled === "1")}
  <label>Account title (the name on your JazzCash account) <input name="pay_jazzcash_title" value="${esc(s.pay_jazzcash_title || "")}" maxlength="60" placeholder="e.g. Muhammad Ahmad"></label>
  <label>Account number (your JazzCash mobile number) <input name="pay_jazzcash_number" value="${esc(s.pay_jazzcash_number || "")}" maxlength="20" inputmode="tel" placeholder="03XXXXXXXXX"></label>
  <p class="fine" style="margin:0">When ON and a number is saved, checkout shows this number and asks the customer for the TID. If the number is empty, JazzCash stays as a simple recorded method, like before.</p>
  </fieldset>
  <fieldset><legend>EasyPaisa</legend>
  ${cb("pay_easypaisa_enabled", s.pay_easypaisa_enabled === "1")}
  <label>Account title <input name="pay_easypaisa_title" value="${esc(s.pay_easypaisa_title || "")}" maxlength="60"></label>
  <label>Account number <input name="pay_easypaisa_number" value="${esc(s.pay_easypaisa_number || "")}" maxlength="20" inputmode="tel" placeholder="03XXXXXXXXX"></label>
  <p class="fine" style="margin:0">Same as JazzCash: ON + number saved = TID flow at checkout.</p>
  </fieldset>
  <fieldset><legend>Card payments (gateway)</legend>
  <p class="fine" style="margin-top:0">Cards need a real <strong>payment gateway merchant account</strong> (for example PayFast or Safepay in Pakistan). When you have one, paste its details here — the Card option then appears at checkout. Until all three fields are filled, the Card option stays hidden and no customer is ever asked for card details by this website. This website never sees or stores card numbers or CVV codes — the gateway's own secure page takes them.</p>
  <label>Provider name <input name="pay_card_provider" value="${esc(s.pay_card_provider || "")}" maxlength="40" placeholder="e.g. PayFast"></label>
  <label>Merchant ID <input name="pay_card_merchant_id" value="${esc(s.pay_card_merchant_id || "")}" maxlength="80"></label>
  <label>API key <input name="pay_card_api_key" value="${esc(s.pay_card_api_key || "")}" maxlength="120"></label>
  <label>Secret key <input name="pay_card_secret" value="${esc(s.pay_card_secret || "")}" maxlength="120" type="password" autocomplete="off"></label>
  <p class="fine" style="margin:0">Gateway-ready: this store already accepts signed payment callbacks at <code>POST /payment/callback/payfast</code> (the provider name in the address can be any word). The callback must carry the order code, amount and status, signed with HMAC-SHA256 using the secret above over the text <code>code:amount:status</code>. When a correct "paid" callback arrives, the order is marked Paid automatically. This is ready for a PayFast/Safepay-style integration once your merchant account exists — no money moves until a real gateway sends a real callback.</p>
  </fieldset>
  <div class="save-bar"><button class="btn" type="submit">Save Payment Settings</button></div></form>`);
}

export function inboxPage(list) {
  const rows = list.map((c) => {
    const wa = waNumber(c.phone);
    return `<article class="review"><h3 style="font-family:Manrope,sans-serif;font-size:17px">${esc(c.name)} — ${esc(c.style)}${c.design_name ? ` <span class="fine">(Ready design: ${esc(c.design_name)})</span>` : ""}</h3>
  <p>Phone: ${esc(c.phone)} ${c.email ? "· Email: " + esc(c.email) : ""} · ${esc(String(c.created_at).slice(0, 16))} · Status: <strong>${esc(c.status)}</strong></p>
  <p>Fabric: ${esc(c.fabric)} · Colour: <span class="swatch" style="background:${esc(c.colour)}"></span> ${esc(c.colour)} · Depth: ${c.opacity}%</p>
  <p>Measurements: ${esc(c.measurements || "—")}</p><p>Notes: ${esc(c.notes || "—")}</p>
  ${c.reference_image ? `<p>Reference photo:<br><img src="${esc(c.reference_image)}" alt="Customer reference for ${esc(c.name)}" width="160" height="160" style="object-fit:cover;border-radius:8px"></p>` : ""}
  <p><a class="btn small ghost" href="tel:${esc(c.phone)}">Call</a> ${wa ? `<a class="btn small ghost" target="_blank" rel="noopener" href="https://wa.me/${wa}">WhatsApp</a>` : ""}
  <form method="post" action="/owner/inbox/${c.id}/status" style="display:inline-flex;gap:.4rem;margin-left:.4rem">${F}<select name="status" aria-label="Request status">
  ${["New", "Contacted", "In Production", "Done"].map((st) => `<option ${c.status === st ? "selected" : ""}>${st}</option>`).join("")}
  </select><button class="btn small" type="submit">Save</button></form></p></article>`;
  }).join("");
  return shell("Custom Inbox", `<h1>Custom Suit Inbox</h1>${rows || `<div class="empty-note"><h3>No custom requests yet</h3><p>Requests from the Custom Designing page will appear here.</p></div>`}`);
}

export function designsAdminPage(designs) {
  const rows = designs.map((d) => `<tr><td data-label="Design"><img src="${esc(d.image)}" alt="" width="44" height="44" style="object-fit:cover;border-radius:6px;vertical-align:middle"> ${esc(d.name)}</td>
  <td data-label="Price">${rs(d.price)}</td><td data-label="Status">${d.active ? "Live" : "Hidden"}</td><td data-label="Edit"><a class="btn small ghost" href="/owner/designs/${d.id}">Edit</a></td></tr>`).join("");
  return shell("Ready Designs", `<h1>Ready Designs (Custom page gallery)</h1>
  <p>These designs show in the "Our Ready Designs" gallery on the Custom Designing page. Each one has an "Order This Design" button for customers.</p>
  <p><a class="btn" href="/owner/designs/new">+ Add Ready Design</a></p>
  <div class="table-wrap"><table class="table"><thead><tr><th>Design</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`);
}
export function designForm(d = {}) {
  const v = (k, dflt = "") => esc(d[k] ?? dflt);
  return shell(d.id ? "Edit Ready Design" : "New Ready Design", `<h1>${d.id ? "Edit" : "New"} Ready Design</h1>
  <form method="post" action="/owner/designs/save" enctype="multipart/form-data" class="form" style="max-width:760px" data-warn>${F}
  ${d.id ? `<input type="hidden" name="id" value="${d.id}">` : ""}
  <fieldset><legend>Design</legend>
  <label>Design name <input name="name" required value="${v("name")}"></label>
  <label>Starting price (Rs) <input name="price" type="number" min="0" value="${v("price", 0)}"></label>
  <label>Description <textarea name="description" rows="3">${v("description")}</textarea></label>
  </fieldset>
  <fieldset><legend>Photo</legend>
    <label>Upload a photo <input type="file" name="photo" accept="image/*"></label>
    <label>Or choose a store photo <select name="image_choice"><option value="">— choose —</option>${["/images/designer-design.webp", "/images/custom-fabric.webp", "/images/designer-board.jpg", "/images/hero-suit.webp", "/images/custom-emerald.jpg"].map((u) => `<option value="${u}" ${d.image === u ? "selected" : ""}>${u.replace("/images/", "")}</option>`).join("")}</select></label>
    <label>Or paste an image address <input name="image" value="${v("image", "/images/designer-design.webp")}"></label>
    ${d.image ? `<p style="margin:0">Current photo:<br><img src="${v("image")}" alt="" width="140" height="140" style="object-fit:cover;border-radius:8px"></p>` : ""}
  </fieldset>
  <fieldset><legend>Status</legend>
  <label><input type="checkbox" name="active" value="1" ${d.active === 0 ? "" : "checked"} style="min-height:0;width:20px;height:20px"> Live in the gallery</label>
  </fieldset>
  <div class="save-bar"><button class="btn" type="submit">Save Design</button><a class="btn ghost" href="/owner/designs">Cancel</a></div></form>
  ${d.id ? `<form method="post" action="/owner/designs/${d.id}/delete" data-confirm="Delete this ready design permanently?" style="margin-top:1rem">${F}<button class="btn danger" type="submit">Delete Design</button></form>` : ""}`);
}

export function accountsPage(a) {
  const stat = (val, label, neg = false) => `<div class="stat${neg ? " neg" : ""}"><strong>${val}</strong><span>${label}</span></div>`;
  const rows = a.expenses.map((e) => `<tr><td data-label="Expense">${esc(e.label)}</td><td data-label="Amount">${rs(e.amount)}</td><td data-label="Date">${esc(String(e.created_at).slice(0, 10))}</td>
  <td data-label="Delete"><form method="post" action="/owner/accounts/expenses/${e.id}/delete" data-confirm="Delete this expense?">${F}<button class="btn small danger" type="submit">Delete</button></form></td></tr>`).join("");
  return shell("Accounts", `<h1>Accounts</h1>
  <p class="fine">Separate accounts book for this store. Figures come from your real orders (delivered / returned) and the expenses you add below. <strong>How it works:</strong> Revenue counts DELIVERED orders only. Profit = delivered revenue − the cost price of those suits (cost price is set on each suit's edit page). Returns loss = the value of returned orders. Net = gross profit − returns handling − expenses. No figure here is invented — if there are no delivered orders, revenue is Rs 0.</p>
  <form method="get" action="/owner/accounts" class="form inline" style="margin-bottom:.6rem">
    <label>Month <input type="month" name="month" value="${esc(a.month || "")}"></label>
    <button class="btn" type="submit">Show Month</button>
    ${a.month ? `<a class="btn ghost" href="/owner/accounts">All time</a>` : ""}
    <a class="btn ghost csv-link" href="/owner/accounts/export.csv${a.month ? "?month=" + esc(a.month) : ""}">Export CSV</a>
  </form>
  <div class="stats">
    ${stat(a.deliveredCount, "Orders delivered")}
    ${stat(a.returnedCount, "Orders returned")}
    ${stat(rs(a.revenue), "Revenue from delivered orders")}
    ${stat(rs(a.costOfDelivered), "Cost of delivered suits")}
    ${stat(rs(a.grossProfit), "Gross profit", a.grossProfit < 0)}
    ${stat(rs(a.returnsLoss), "Value of returned orders", true)}
    ${stat(rs(a.expensesTotal), "Expenses", true)}
    ${stat(rs(a.netProfit), a.netProfit >= 0 ? "Net profit" : "Net loss", a.netProfit < 0)}
  </div>
  <h2>Add an expense</h2>
  <form method="post" action="/owner/accounts/expenses" class="form inline">${F}
    <label>What for? <input name="label" required maxlength="80" placeholder="Shop rent, fabric, courier…"></label>
    <label>Amount (Rs) <input name="amount" type="number" min="0" required></label>
    <button class="btn" type="submit">Add Expense</button></form>
  <h2>Expenses</h2>
  ${a.expenses.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Expense</th><th>Amount</th><th>Date</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : "<p>No expenses recorded for this period.</p>"}`);
}

export function analyticsPage(a) {
  const max = Math.max(1, ...a.days.map((d) => d.views));
  const rangeBtn = (v, label) => `<a class="tab${a.range === v ? " active" : ""}" href="/owner/analytics?range=${v}">${label}</a>`;
  return shell("Analytics", `<h1>Analytics</h1>
  <div class="tabs">${rangeBtn("7", "Last 7 days")}${rangeBtn("30", "Last 30 days")}${rangeBtn("90", "Last 90 days")}
  <a class="btn small ghost csv-link" href="/owner/analytics/export.csv?range=${esc(a.range)}" style="margin-left:auto">Export CSV</a></div>
  <div class="stats">
    <div class="stat"><strong>${a.totalViews}</strong><span>Page views (period)</span></div>
    <div class="stat"><strong>${a.totalOrders}</strong><span>Orders (all time)</span></div>
    <div class="stat"><strong>${a.conversion}%</strong><span>Orders per 100 views</span></div>
    <div class="stat"><strong>${rs(a.revenue)}</strong><span>Revenue, delivered (period)</span></div>
    <div class="stat"><strong>${a.mobilePct}%</strong><span>Visitors on mobile</span></div>
  </div>
  <h2>Visitors per day</h2>
  ${a.days.length ? `<div class="chart-box">${a.days.map((d) => `<div class="bar-row"><span>${esc(d.day)}</span><span class="bar-track"><span class="bar-fill" style="display:block;width:${Math.round(d.views / max * 100)}%"></span></span><span>${d.views}</span></div>`).join("")}</div>
  <div class="table-wrap"><table class="table"><thead><tr><th>Day</th><th>Views (table)</th></tr></thead><tbody>${a.days.map((d) => `<tr><td data-label="Day">${esc(d.day)}</td><td data-label="Views">${d.views}</td></tr>`).join("")}</tbody></table></div>`
  : `<div class="empty-note"><h3>No visits in this period</h3><p>Share your store link and visits will appear here.</p></div>`}
  <h2>Top suits (by orders)</h2>
  ${a.top.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Suit</th><th>Ordered</th></tr></thead><tbody>${a.top.map((t) => `<tr><td data-label="Suit">${esc(t.name)}</td><td data-label="Ordered">${t.qty}</td></tr>`).join("")}</tbody></table></div>` : "<p>No orders yet.</p>"}
  <h2>Searched but not found</h2>
  <p class="fine">Words customers typed in the suit search that matched nothing — stock these, or name a suit so it matches.</p>
  ${a.misses.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Search</th><th>Times</th></tr></thead><tbody>${a.misses.map((m) => `<tr><td data-label="Search">${esc(m.term)}</td><td data-label="Times">${m.n}</td></tr>`).join("")}</tbody></table></div>` : "<p>Nothing yet — every search has found a suit.</p>"}
  <p class="fine">Note: individual add-to-bag and checkout-start events are not tracked separately in this build; views, orders and searches are real recorded data.</p>`);
}

export function codesPage(codes) {
  const rows = codes.map((c) => `<tr><td data-label="Code"><strong>${esc(c.code)}</strong> <button class="btn small ghost" type="button" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc(c.code)}');this.textContent='Copied ✓'">Copy</button></td>
  <td data-label="Discount">${c.percent}%</td>
  <td data-label="Used">${c.used || 0} orders</td>
  <td data-label="Expires">${c.expires_at ? esc(String(c.expires_at).slice(0, 10)) : "Never"}</td>
  <td data-label="Status"><span class="status-badge ${c.active ? "st-delivered" : "st-cancelled"}">${c.active ? "Active" : "Off"}</span></td>
  <td data-label="Delete"><form method="post" action="/owner/codes/${esc(c.code)}/delete" data-confirm="Delete discount code ${esc(c.code)}?">${F}<button class="btn small danger" type="submit">Delete</button></form></td></tr>`).join("");
  return shell("Discount Codes", `<h1>Discount Codes</h1>
  <p class="fine">Percentage discounts per suit are set on each suit's edit page (the % OFF badge is automatic). Codes below are validated on the server at checkout, including their expiry date.</p>
  <form method="post" action="/owner/codes" class="form inline">${F}
  <label>Code <input name="code" required maxlength="20" placeholder="EID10"></label>
  <label>Percent off <input name="percent" type="number" min="1" max="90" required></label>
  <label>Expires on (optional) <input name="expires_at" type="date"></label>
  <button class="btn" type="submit">Add Code</button></form>
  <div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Discount</th><th>Used</th><th>Expires</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`);
}

export function articlesAdminPage(articles) {
  const rows = articles.map((a) => `<tr><td data-label="Title">${esc(a.title)}</td><td data-label="Edit"><a class="btn small ghost" href="/owner/articles/${a.id}">Edit</a></td></tr>`).join("");
  return shell("Articles", `<h1>Articles (SEO)</h1><p><a class="btn" href="/owner/articles/new">+ New Article</a></p>
  <p class="fine">The long guide on the home page is one of these articles — edit it like any other. In the text, a line starting with ### makes a heading, lines starting with "- " make a list, and a line like [[figure:/images/women-winter.jpg|Caption]] places a photo.</p>
  <div class="table-wrap"><table class="table"><thead><tr><th>Title</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`);
}
export function articleForm(a = {}) {
  const v = (k) => esc(a[k] ?? "");
  return shell(a.id ? "Edit Article" : "New Article", `<h1>${a.id ? "Edit" : "New"} Article</h1>
  <form method="post" action="/owner/articles/save" class="form" style="max-width:760px" data-warn>${F}
  ${a.id ? `<input type="hidden" name="id" value="${a.id}">` : ""}
  <label>Title <input name="title" required value="${v("title")}"></label>
  <label>Short summary (shown in search results) <input name="excerpt" value="${v("excerpt")}"></label>
  <label>Article text (blank line = new paragraph; ### = heading; [[figure:/images/photo.jpg|Caption]] = photo) <textarea name="body" rows="16">${v("body")}</textarea></label>
  <div class="save-bar"><button class="btn" type="submit">Save Article</button><a class="btn ghost" href="/owner/articles">Cancel</a></div></form>
  ${a.id ? `<form method="post" action="/owner/articles/${a.id}/delete" data-confirm="Delete this article permanently?" style="margin-top:1rem">${F}<button class="btn danger" type="submit">Delete Article</button></form>` : ""}`);
}

export function designPage(s) {
  const f = (k, label, type = "input") => type === "textarea"
    ? `<label>${label} <textarea name="${k}" rows="4">${esc(s[k] || "")}</textarea></label>`
    : `<label>${label} <input name="${k}" value="${esc(s[k] || "")}"></label>`;
  const pageToggle = (key, label) => `<label><input type="checkbox" name="page_${key}" value="1" ${s["page_" + key] !== "0" ? "checked" : ""} style="min-height:0;width:20px;height:20px"> ${label} page ON (untick to hide the page, its menu link AND its web address)</label>`;
  const svcToggle = (key, label) => `<label><input type="checkbox" name="svc_${key}" value="1" ${s["svc_" + key] !== "0" ? "checked" : ""} style="min-height:0;width:20px;height:20px"> ${label}</label>`;
  return shell("Design & Colours", `<h1>Design &amp; Colours</h1>
  <form method="post" action="/owner/design" class="form" style="max-width:760px" data-warn>${F}
  <fieldset><legend>Store identity</legend>
  ${f("store_name", "Store name")}${f("tagline", "Tagline")}${f("announcement", "Announcement bar text (rotates with a second message)")}
  </fieldset>
  <fieldset><legend>Theme colours</legend>
  <label>Brand colour (buttons, headings, header accents) <input type="color" name="primary_colour" value="${esc(s.primary_colour)}"></label>
  <label>Accent colour (highlights) <input type="color" name="accent_colour" value="${esc(s.accent_colour)}"></label>
  <p class="fine" style="margin:0">The background always stays white and the text dark — only these theme colours change, so the store always stays easy to read.</p>
  </fieldset>
  <fieldset><legend>Pages on / off</legend>
  ${pageToggle("women", "Women")}${pageToggle("men", "Men")}${pageToggle("trousers", "Trousers")}${pageToggle("shirts", "Shirts")}${pageToggle("designer", "Designer Designs")}${pageToggle("custom", "Custom Designing")}${pageToggle("articles", "Articles")}
  </fieldset>
  <fieldset><legend>Services on / off</legend>
  <p class="fine" style="margin-top:0">Switch off any service you cannot offer right now — it disappears from the website completely. Switch it back on here any time. (Payment methods are switched on the Payments page.)</p>
  ${svcToggle("wa_float", "WhatsApp floating button (the green chat button on every page)")}
  ${svcToggle("newsletter", "Newsletter signup (footer section)")}
  ${svcToggle("reviews", "Product reviews (stars, review list and the review form)")}
  ${svcToggle("custom", "Custom Designing studio submissions (the page stays, the form is paused with a notice)")}
  ${svcToggle("ready_order", "Ready Designs ordering (designs stay visible, the Order buttons hide)")}
  </fieldset>
  <fieldset><legend>Sale &amp; home page</legend>
  <label>Sale ends at (leave empty for no sale countdown) <input type="datetime-local" name="sale_ends" value="${esc(String(s.sale_ends || "").slice(0, 16))}"></label>
  ${f("hero_title", "Home page headline")}${f("hero_text", "Home page text", "textarea")}
  </fieldset>
  <fieldset><legend>Contact &amp; SEO</legend>
  ${f("phone", "Contact phone")}${f("email", "Contact email")}${f("address", "Shop address")}
  ${f("seo_title", "SEO title (Google)")}${f("seo_description", "SEO description (Google)", "textarea")}
  <label>Google AdSense code (paste the full script AdSense gives you — leave empty for no ads; it loads only on the Home and Article pages) <textarea name="adsense_code" rows="4" class="codebox">${esc(s.adsense_code || "")}</textarea></label>
  </fieldset>
  <fieldset><legend>Policy &amp; About pages</legend>
  <p class="fine" style="margin:0">These texts appear on the Privacy Policy, Terms &amp; Conditions and About Us pages (linked in the store footer — Google AdSense expects them). Same writing rules as articles: ### = heading, blank line = new paragraph.</p>
  <label>Privacy Policy text <textarea name="privacy_text" rows="10">${esc(s.privacy_text || "")}</textarea></label>
  <label>Terms &amp; Conditions text <textarea name="terms_text" rows="10">${esc(s.terms_text || "")}</textarea></label>
  <label>About Us text <textarea name="about_text" rows="8">${esc(s.about_text || "")}</textarea></label>
  </fieldset>
  <div class="save-bar"><button class="btn" type="submit">Save All Settings</button></div></form>`);
}

export function whatsappPage(s, { cloudOn, lockouts = [], testNote = "" }) {
  const numSet = Boolean(s.admin_whatsapp);
  return shell("WhatsApp & Security", `<h1>WhatsApp</h1>
  <p class="fine">Three numbers, three different jobs. All are optional except the main one — and nothing is sent anywhere until you save a number.</p>
  ${testNote ? `<p class="ok-note">${esc(testNote)}</p>` : ""}
  <form method="post" action="/owner/whatsapp" class="form" style="max-width:680px" data-warn>${F}
  <fieldset><legend>Your WhatsApp numbers</legend>
  <label>1) Main admin number <input name="admin_whatsapp" value="${esc(s.admin_whatsapp || "")}" placeholder="923001234567" inputmode="tel"></label>
  <p class="fine" style="margin:-.3rem 0 .7rem">Your own number. It receives the login code (OTP) for this panel, the new-order alerts, and — if no support number is saved — it is also the number customers chat to from the green button.</p>
  <label>2) Orders alert number 2 (optional) <input name="wa_orders_number" value="${esc(s.wa_orders_number || "")}" placeholder="92300xxxxxxx" inputmode="tel"></label>
  <p class="fine" style="margin:-.3rem 0 .7rem">A second person who should also hear about every new order — for example your shop manager. Order alerts go to this number as well as the main number.</p>
  <label>3) Support number (optional) <input name="wa_support_number" value="${esc(s.wa_support_number || "")}" placeholder="92300xxxxxxx" inputmode="tel"></label>
  <p class="fine" style="margin:-.3rem 0 0">The number customers chat to. If you save one, the green WhatsApp button on every page and the Contact page use THIS number for customer chats. If you leave it empty, customers chat to the main number.</p>
  </fieldset>
  <fieldset><legend>Connect automatic WhatsApp (free Meta Cloud API)</legend>
  <p style="margin-top:0">Right now: <strong>${cloudOn ? "Connected ✓ — codes and alerts are sent automatically on WhatsApp." : "Not connected — simple mode."}</strong></p>
  ${cloudOn ? "" : `<p class="ok-note"><strong>Simple mode:</strong> the login code appears on the login screen itself, and order alerts wait on the Dashboard with one-tap WhatsApp buttons. Automatic WhatsApp OTP needs the free Meta connection below.</p>`}
  <ol style="margin:.4rem 0 .8rem;padding-left:1.3rem">
    <li>Go to <strong>developers.facebook.com</strong> and create a free Meta app (type: Business).</li>
    <li>In the app, add the <strong>WhatsApp</strong> product and add your phone number — Meta shows you a <strong>Phone Number ID</strong> and a temporary <strong>Access Token</strong>.</li>
    <li>Copy those two values into the two boxes below and press Save.</li>
    <li>Press "Send test message" — if a WhatsApp message arrives on your main number, you are connected.</li>
  </ol>
  <label>Phone Number ID <input name="wa_cloud_phone_id" value="${esc(s.wa_cloud_phone_id || "")}" maxlength="40" placeholder="e.g. 1045xxxxxxxxxxx"></label>
  <label>Access Token <input name="wa_cloud_token" value="${esc(s.wa_cloud_token || "")}" maxlength="300" type="password" autocomplete="off" placeholder="EAAxxxxxxxxxxxx"></label>
  <p class="fine" style="margin:0">These two values are stored only in your store's own settings. (Setting the WHATSAPP_TOKEN and WHATSAPP_PHONE_ID environment variables on your hosting works too — the panel values win.)</p>
  </fieldset>
  <div class="save-bar"><button class="btn" type="submit">Save WhatsApp Settings</button></div></form>
  <form method="post" action="/owner/whatsapp/test" style="margin-top:1rem">${F}<button class="btn ghost" type="submit">Send test message to my main number</button></form>
  <h2 style="margin-top:2rem">Security &amp; two-factor login</h2>
  <form method="post" action="/owner/whatsapp" class="form" style="max-width:680px">${F}
  <input type="hidden" name="security_only" value="1">
  <p style="margin-top:0">Two-factor login: <strong>${numSet ? (s.wa_2fa !== "0" ? "ON" : "OFF") : "OFF (no main number saved)"}</strong>. When ON, after your password a 6-digit code is required — sent to your main number on WhatsApp when the Meta connection above is live, otherwise shown on the login screen (simple mode).</p>
  <label><input type="checkbox" name="wa_2fa" value="1" ${s.wa_2fa !== "0" ? "checked" : ""} style="min-height:0;width:20px;height:20px"> Two-factor login ON</label>
  <button class="btn" type="submit">Save Security Setting</button></form>
  <ul class="checklist">
    <li>🔒 Password: set by the OWNER_PASSWORD environment variable on your hosting — it cannot be changed from this panel, so nobody who reaches the panel can lock you out.</li>
    <li>🔑 Login codes expire in 10 minutes; 5 wrong codes end the attempt; 5 wrong passwords lock the IP for 10 minutes.</li>
    <li>🛡 Every page is served with security headers (no framing by other sites, no content sniffing, strict referrer policy and a content security policy), forms are protected with CSRF tokens, and the panel is blocked from search engines.</li>
  </ul>
  ${lockouts.length ? `<p><strong>Currently locked-out addresses (too many wrong passwords):</strong> ${lockouts.map(esc).join(", ")}</p>` : `<p class="fine">No addresses are currently locked out.</p>`}
  <form method="post" action="/owner/logout-all" data-confirm="Log out every owner session, including this one? You will need to log in again.">${F}<button class="btn danger" type="submit">Log out all sessions</button></form>
  <p class="fine">If no main number is saved: two-factor is off (password only), no order alerts are queued, and no WhatsApp button appears on the store.</p>`);
}

export function socialPage(s) {
  return shell("Social Media", `<h1>Social Media</h1>
  <form method="post" action="/owner/social" class="form" style="max-width:640px">${F}
  <label>Facebook Page address <input name="facebook_url" value="${esc(s.facebook_url || "")}" placeholder="https://facebook.com/yourpage"></label>
  <label>Instagram address <input name="instagram_url" value="${esc(s.instagram_url || "")}" placeholder="https://instagram.com/yourshop"></label>
  <label><input type="checkbox" name="social_autopost" value="1" ${s.social_autopost === "1" ? "checked" : ""} style="min-height:0;width:20px;height:20px"> I want new suits auto-posted to Facebook / Instagram when possible</label>
  <button class="btn" type="submit">Save</button></form>
  <h2>What works today</h2>
  <ul>
    <li>Your Facebook and Instagram links appear in the store footer.</li>
    <li>Every suit page has share buttons — Facebook, WhatsApp and X — carrying that suit's real link, so you (or any customer) can post a suit in two taps.</li>
  </ul>
  <h2>Honest note about auto-posting</h2>
  <p>Automatic posting of new suits to Facebook/Instagram needs (1) this store live on its public website address and (2) Meta's approval of a Facebook app connected to your Page. That approval is Meta's process, not something this file can switch on by itself. Your preference above is saved, so once your store is public and the Meta app is approved, auto-posting can be connected without changing anything here.</p>`);
}

export function backupPage() {
  return shell("Backup", `<h1>Backup</h1>
  <p>Download a full copy of your store's database — suits, orders, custom requests, articles, settings, accounts and analytics — as one file, or a readable JSON export of every table.</p>
  <p><a class="btn" href="/owner/backup/download">Download database backup (.db)</a></p>
  <p><a class="btn ghost" href="/owner/backup/export.json">Download data export (.json)</a></p>
  <p class="fine">Keep the backup somewhere safe (your email or a USB). Product photos live in the <code>public/images</code> and <code>public/uploads</code> folders of the store — copy those folders too for a complete backup.</p>
  <h2>Restore</h2>
  <p>Restoring is deliberately <strong>not</strong> a one-click button in this panel: uploading the wrong file would overwrite your live store. To restore, stop the store, replace <code>data/store.db</code> with your backup file (keep a copy of the current one first), and start the store again — the steps are in DEPLOY-GUIDE.md. The store never accepts a restore file silently.</p>`);
}
