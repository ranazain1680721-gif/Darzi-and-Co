// Darzi & Co. — client JS per the Interface & Styling Specification:
// toasts (no alert boxes), mobile drawer + bottom nav, header search,
// announcement rotation, filter bottom sheet with chips + live count,
// product selectors, bag with quantities + delivery, checkout with
// Pakistan phone validation and duplicate-submit protection, newsletter,
// custom studio preview, sale countdown, PWA. Vanilla JS, no dependencies.
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const CSRF = (document.querySelector('meta[name="csrf-token"]') || {}).content || "";
const csrfHeaders = (extra = {}) => ({ ...extra, "x-csrf-token": CSRF });
const pkrFmt = (n) => "PKR." + Number(n || 0).toLocaleString("en-PK");
const bag = JSON.parse(localStorage.getItem("dz-bag") || "[]");
const wish = JSON.parse(localStorage.getItem("dz-wish") || "[]");
const saveBag = () => { localStorage.setItem("dz-bag", JSON.stringify(bag)); updateCounts(); };
const saveWish = () => { localStorage.setItem("dz-wish", JSON.stringify(wish)); updateCounts(); };
function updateCounts() {
  const b = $("#bag-count"), w = $("#wish-count");
  if (b) b.textContent = bag.reduce((n, i) => n + i.qty, 0);
  if (w) w.textContent = wish.length;
}

/* ---------- Toasts (§32/§36) ---------- */
function toast(msg, type = "success", ms = 4500) {
  const region = $("#toast-region");
  if (!region) return;
  const t = document.createElement("div");
  t.className = "toast " + type;
  t.innerHTML = `<span></span><button type="button" aria-label="Dismiss">✕</button>`;
  t.querySelector("span").textContent = msg;
  const close = () => t.remove();
  t.querySelector("button").addEventListener("click", close);
  region.appendChild(t);
  setTimeout(close, ms);
}

/* ---------- Header: scroll shadow, search toggle (§4) ---------- */
const header = $("#site-header");
if (header) addEventListener("scroll", () => header.classList.toggle("scrolled", scrollY > 4), { passive: true });
const searchToggle = $("#search-toggle"), searchBox = $("#search-box");
if (searchToggle && searchBox) searchToggle.addEventListener("click", () => {
  searchBox.classList.toggle("open");
  if (searchBox.classList.contains("open")) $("#site-search").focus();
});

/* ---------- Announcement rotation + close (§3) ---------- */
(() => {
  const box = $("#announce"), msgEl = $("#announce-msg");
  if (!box || !msgEl) return;
  if (sessionStorage.getItem("dz-announce-closed")) { box.remove(); return; }
  const msgs = window.ANNOUNCE || [msgEl.textContent];
  let i = 0;
  if (msgs.length > 1) setInterval(() => { i = (i + 1) % msgs.length; msgEl.textContent = msgs[i]; }, 5000);
  $("#announce-close").addEventListener("click", () => { sessionStorage.setItem("dz-announce-closed", "1"); box.remove(); });
})();

/* ---------- Mobile drawer (§5) ---------- */
(() => {
  const drawer = $("#drawer"), bd = $("#drawer-backdrop"), openBtn = $("#menu-btn"), closeBtn = $("#drawer-close");
  if (!drawer) return;
  const set = (open) => {
    drawer.classList.toggle("open", open);
    bd.classList.toggle("open", open);
    document.body.classList.toggle("no-scroll", open);
    if (openBtn) openBtn.setAttribute("aria-expanded", String(open));
    if (open) closeBtn.focus(); else if (openBtn) openBtn.focus();
  };
  openBtn && openBtn.addEventListener("click", () => set(true));
  closeBtn && closeBtn.addEventListener("click", () => set(false));
  bd && bd.addEventListener("click", () => set(false));
  addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
})();

/* ---------- Footer accordions: collapsed on small screens (§18) ---------- */
if (innerWidth <= 820) $$(".f-acc").forEach((d) => { d.open = false; });

/* ---------- Newsletter (§18) ---------- */
const nlForm = $("#newsletter-form");
if (nlForm) nlForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#nl-email").value.trim();
  const msg = $("#nl-msg");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "Please enter a valid email address."; msg.className = "nl-msg err"; return; }
  try {
    const r = await fetch("/api/newsletter", { method: "POST", headers: csrfHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ email }) });
    const d = await r.json();
    if (d.ok) { msg.textContent = "Subscribed — thank you!"; msg.className = "nl-msg ok"; nlForm.reset(); }
    else { msg.textContent = d.error || "Could not subscribe. Please try again."; msg.className = "nl-msg err"; }
  } catch { msg.textContent = "Network error — please try again."; msg.className = "nl-msg err"; }
});

/* ---------- Bag / wishlist actions ---------- */
let productsCache = null;
async function allProducts() {
  if (!productsCache) productsCache = await (await fetch("/api/products")).json();
  return productsCache;
}
async function productInfo(id) { return (await allProducts()).find((p) => p.id === id); }
async function addToBag(id, size = "M", fit = "Regular Fit", qty = 1, silent = false) {
  const p = await productInfo(id);
  if (!p) return;
  const found = bag.find((i) => i.id === id && i.size === size && i.fit === fit);
  if (found) found.qty += qty; else bag.push({ id, size, fit, qty });
  saveBag();
  if (!silent) toast(p.name + " added to your bag.");
}
document.addEventListener("click", async (e) => {
  const qa = e.target.closest("[data-quick]");
  if (qa) {
    // Quick-add circle (on the card image): single-size products add the
    // default size straight to the bag; products with several sizes open
    // the product page so the customer picks a size first.
    if (Number(qa.dataset.sizes) > 1) return; // follow the link to the product page
    e.preventDefault();
    addToBag(Number(qa.dataset.quick), qa.dataset.size || "M");
    return;
  }
  const add = e.target.closest("[data-add]");
  if (add) addToBag(Number(add.dataset.add));
  const w = e.target.closest("[data-wish]");
  if (w) {
    const id = Number(w.dataset.wish);
    const i = wish.indexOf(id);
    if (i >= 0) { wish.splice(i, 1); toast("Removed from wishlist.", "warn"); } else { wish.push(id); toast("Saved to your wishlist."); }
    saveWish(); if (window.WISHLIST_PAGE) renderWishlist();
  }
});

/* ---------- Shop filters + bottom sheet (§10) ---------- */
const grid = $("#grid");
if (grid) {
  let missTimer = null;
  const sheet = $("#filter-sheet");
  const openSheet = () => { sheet && sheet.classList.add("open"); if (innerWidth <= 820) document.body.classList.add("no-scroll"); const b = $("#sheet-open"); if (b) b.setAttribute("aria-expanded", "true"); };
  const closeSheet = () => { sheet && sheet.classList.remove("open"); document.body.classList.remove("no-scroll"); const b = $("#sheet-open"); if (b) b.setAttribute("aria-expanded", "false"); };
  // Place the Filter and Sort button on the collection bar row (reference layout).
  const fsTools = document.querySelector(".filter-tools"), collBar = document.querySelector(".coll-bar");
  if (fsTools && collBar) collBar.appendChild(fsTools);
  $("#sheet-open") && $("#sheet-open").addEventListener("click", () => { sheet && sheet.classList.contains("open") ? closeSheet() : openSheet(); });
  $("#sheet-open-sort") && $("#sheet-open-sort").addEventListener("click", openSheet);
  $("#sheet-apply") && $("#sheet-apply").addEventListener("click", closeSheet);
  const chips = $("#active-chips");
  const apply = () => {
    const q = $("#f-search").value.toLowerCase(), catEl = $("#f-cat"), colEl = $("#f-colour"), sort = $("#f-sort").value;
    const cat = catEl ? catEl.value : "", col = colEl ? colEl.value : "";
    const cards = [...grid.children];
    let visible = 0;
    for (const c of cards) {
      const ok = (!q || c.dataset.name.includes(q)) && (!cat || c.dataset.category === cat) && (!col || c.dataset.colour === col);
      c.hidden = !ok; if (ok) visible++;
    }
    if (sort) cards.sort((a, b) => sort === "low" ? a.dataset.price - b.dataset.price : sort === "high" ? b.dataset.price - a.dataset.price : sort === "rating" ? (b.dataset.rating || 0) - (a.dataset.rating || 0) : 0)
      .forEach((c) => grid.appendChild(c));
    const nr = $("#no-results"); if (nr) nr.hidden = visible > 0;
    const rc = $("#result-count"); if (rc) rc.textContent = visible + (visible === 1 ? " suit" : " suits");
    if (chips) {
      const active = [["Search", q], ["Type", cat], ["Colour", col], ["Sort", sort ? $("#f-sort").selectedOptions[0].textContent : ""]].filter(([, v]) => v);
      chips.innerHTML = active.map(([k, v]) => `<span class="chip">${k}: ${v}</span>`).join("");
    }
    clearTimeout(missTimer);
    if (q.length >= 3 && visible === 0) {
      missTimer = setTimeout(() => {
        fetch("/api/search-miss", { method: "POST", headers: csrfHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ term: q }) }).catch(() => {});
      }, 900);
    }
  };
  const resetFilters = () => {
    ["f-search", "f-cat", "f-colour", "f-sort"].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ""; });
    apply();
  };
  ["f-search", "f-cat", "f-colour", "f-sort"].forEach((id) => { const el = document.getElementById(id); el && el.addEventListener("input", apply); });
  $("#clear-filters") && $("#clear-filters").addEventListener("click", resetFilters);
  $("#sheet-reset") && $("#sheet-reset").addEventListener("click", resetFilters);
  if (window.SEARCH_Q) { const s = $("#f-search"); if (s) { s.value = window.SEARCH_Q; } }
  apply();
}

/* ---------- Product page: selectors, gallery, sticky bar (§11) ---------- */
function segWire(segId, inputId, attr) {
  const seg = document.getElementById(segId), input = document.getElementById(inputId);
  if (!seg || !input) return;
  seg.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-" + attr + "]");
    if (!btn || btn.disabled) return;
    seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
    btn.setAttribute("aria-pressed", "true");
    input.value = btn.dataset[attr];
  });
}
segWire("size-seg", "buy-size", "size");
segWire("fit-seg", "buy-fit", "fit");
(() => {
  const qty = $("#buy-qty"), minus = $("#qty-minus"), plus = $("#qty-plus");
  if (!qty) return;
  const max = Number(qty.max) || 10;
  const sync = () => { minus.disabled = Number(qty.value) <= 1; plus.disabled = Number(qty.value) >= max; };
  minus && minus.addEventListener("click", () => { qty.value = Math.max(1, Number(qty.value) - 1); sync(); });
  plus && plus.addEventListener("click", () => { qty.value = Math.min(max, Number(qty.value) + 1); sync(); });
  qty.addEventListener("change", () => { qty.value = Math.min(max, Math.max(1, Number(qty.value) || 1)); sync(); });
  sync();
})();
(() => {
  const track = $("#gallery-track"), dots = $("#gallery-dots");
  if (!track) return;
  $$(".gallery-thumbs img").forEach((t) => t.addEventListener("click", () => {
    track.scrollTo({ left: track.clientWidth * Number(t.dataset.thumb), behavior: "smooth" });
  }));
  track.addEventListener("scroll", () => {
    const i = Math.round(track.scrollLeft / track.clientWidth);
    $$(".gallery-thumbs img").forEach((t, j) => t.classList.toggle("active", i === j));
    if (dots) [...dots.children].forEach((d, j) => d.classList.toggle("active", i === j));
  }, { passive: true });
})();
const buyForm = $("#buy-form");
if (buyForm && window.PRODUCT) {
  const collect = () => ({ size: $("#buy-size").value, fit: $("#buy-fit").value, qty: Number($("#buy-qty").value) || 1 });
  buyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { size, fit, qty } = collect();
    await addToBag(PRODUCT.id, size, fit, qty);
  });
  const buyNow = $("#buy-now");
  buyNow && buyNow.addEventListener("click", async () => {
    const { size, fit, qty } = collect();
    await addToBag(PRODUCT.id, size, fit, qty, true);
    location.href = "/bag";
  });
  const sticky = $("#sticky-add");
  sticky && sticky.addEventListener("click", async () => {
    const { size, fit, qty } = collect();
    await addToBag(PRODUCT.id, size, fit, qty);
  });
}

/* ---------- Wishlist page ---------- */
async function renderWishlist() {
  const g = $("#wish-grid"); if (!g) return;
  const all = await allProducts();
  const items = all.filter((p) => wish.includes(p.id));
  $("#wish-empty").hidden = items.length > 0;
  g.innerHTML = items.map((p) => `<article class="card"><a class="card-img" href="/product/${p.slug}"><img src="${p.image}" alt="${p.name}" loading="lazy"></a>
    <div class="card-body"><p class="card-cat">${p.category || ""}</p><h3><a href="/product/${p.slug}">${p.name}</a></h3><p class="price">${pkrFmt(p.price)}</p>
    <div class="card-actions"><button class="btn small" data-add="${p.id}">Add to Bag</button></div></div></article>`).join("");
}
if (window.WISHLIST_PAGE) renderWishlist();

/* ---------- Bag + checkout (§12, §13) ---------- */
const bagItemsEl = $("#bag-items");
if (bagItemsEl) {
  let discountPercent = Number(localStorage.getItem("dz-coupon-pct") || 0);
  let appliedCode = localStorage.getItem("dz-coupon") || "";
  const isCheckout = Boolean($("#checkout-form"));
  async function renderBag() {
    const all = await allProducts();
    const byId = Object.fromEntries(all.map((p) => [p.id, p]));
    let subtotal = 0, delivery = 0;
    if (!bag.length) {
      bagItemsEl.innerHTML = `<div class="empty-note"><h3>Your bag is empty</h3><p>Add a suit you love and it will appear here.</p><a class="btn ghost" href="/">Continue Shopping</a></div>`;
    } else {
      bagItemsEl.innerHTML = bag.map((i, idx) => {
        const p = byId[i.id]; if (!p) return "";
        subtotal += p.price * i.qty;
        delivery += (p.delivery === "paid" ? Number(p.delivery_charge) || 0 : 0);
        return `<div class="bag-row"><img src="${p.image}" alt="${p.name}">
          <div class="grow"><strong style="color:var(--ink)">${p.name}</strong><br><span class="fine">${i.size} · ${i.fit}</span><br>
          <span class="qty"><button type="button" data-dec="${idx}" aria-label="Decrease quantity">−</button><input value="${i.qty}" readonly aria-label="Quantity"><button type="button" data-inc="${idx}" aria-label="Increase quantity">+</button></span></div>
          <span class="line-price">${pkrFmt(p.price * i.qty)}</span>
          <button class="btn small ghost" type="button" data-remove="${idx}">Remove</button></div>`;
      }).join("");
    }
    const discount = Math.round((subtotal + delivery) * discountPercent / 100);
    $("#co-subtotal").textContent = pkrFmt(subtotal);
    $("#co-delivery").textContent = delivery ? pkrFmt(delivery) : "FREE";
    $("#co-discount").textContent = pkrFmt(discount);
    $("#co-total").textContent = pkrFmt(subtotal + delivery - discount);
    const cn = $("#co-code-name"); if (cn) cn.textContent = appliedCode ? "(" + appliedCode + ")" : "";
    const msg = $("#co-msg");
    if (msg && appliedCode) msg.innerHTML = `<span class="coupon-ok" style="display:flex">${appliedCode} applied — ${discountPercent}% off <button type="button" id="coupon-remove">Remove</button></span>`;
    bagItemsEl.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => { bag.splice(Number(b.dataset.remove), 1); saveBag(); renderBag(); }));
    bagItemsEl.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => { const it = bag[Number(b.dataset.inc)]; const p = byId[it.id]; it.qty = Math.min(p && p.stock ? p.stock : 10, it.qty + 1); saveBag(); renderBag(); }));
    bagItemsEl.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => { const it = bag[Number(b.dataset.dec)]; it.qty = Math.max(1, it.qty - 1); saveBag(); renderBag(); }));
    const rm = $("#coupon-remove");
    rm && rm.addEventListener("click", () => { discountPercent = 0; appliedCode = ""; localStorage.removeItem("dz-coupon"); localStorage.removeItem("dz-coupon-pct"); const m = $("#co-msg"); if (m) m.textContent = ""; renderBag(); });
    const tc = $("#to-checkout"); if (tc) tc.style.display = bag.length ? "" : "none";
  }
  renderBag();
  const applyBtn = $("#co-apply");
  if (applyBtn) applyBtn.addEventListener("click", async () => {
    const code = $("#co-code").value.trim();
    const msg = $("#co-msg");
    if (!code) return;
    const r = await fetch("/api/discount/" + encodeURIComponent(code));
    if (r.ok) {
      const d = await r.json();
      discountPercent = d.percent; appliedCode = d.code;
      localStorage.setItem("dz-coupon", d.code); localStorage.setItem("dz-coupon-pct", String(d.percent));
      msg.textContent = "";
      toast(`Code applied: ${d.percent}% off.`);
    } else {
      discountPercent = 0; appliedCode = "";
      localStorage.removeItem("dz-coupon"); localStorage.removeItem("dz-coupon-pct");
      msg.innerHTML = `<span class="error">That code is not valid or has expired.</span>`;
    }
    renderBag();
  });

  /* Checkout submit: PK phone validation + duplicate-submit guard (§13) */
  const form = $("#checkout-form");
  if (form) {
    const tidBox = $("#tid-box"), tidText = $("#tid-text"), tidInput = $("#tid-input");
    const tidCfg = () => {
      const sel = form.querySelector('input[name="payment"]:checked');
      if (!sel || !window.PAYCFG) return null;
      if (sel.value === "JazzCash") return window.PAYCFG.jazzcash;
      if (sel.value === "EasyPaisa") return window.PAYCFG.easypaisa;
      return null;
    };
    const syncTid = () => {
      const cfg = tidCfg();
      if (tidBox) {
        tidBox.hidden = !cfg;
        if (cfg && tidText) tidText.innerHTML = "";
        if (cfg && tidText) tidText.textContent = `Send the order total to ${form.querySelector('input[name="payment"]:checked').value}: ${cfg.title} — ${cfg.number}, then enter the Transaction ID (TID) below.`;
      }
    };
    $$(".pay-opt input").forEach((r) => r.addEventListener("change", () => {
      $$(".pay-opt").forEach((o) => o.classList.remove("sel"));
      r.closest(".pay-opt").classList.add("sel");
      syncTid();
    }));
    syncTid();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errBox = $("#co-error");
      errBox.textContent = "";
      if (!bag.length) { errBox.textContent = "Your bag is empty — add a suit first."; return; }
      const f = Object.fromEntries(new FormData(e.target));
      let phone = String(f.phone || "").replace(/[\s-]/g, "");
      if (phone.startsWith("+92")) phone = "0" + phone.slice(3);
      if (phone.startsWith("92") && phone.length === 12) phone = "0" + phone.slice(2);
      const phoneErr = $("#phone-error"), phoneInput = form.querySelector('[name="phone"]');
      if (!/^03\d{9}$/.test(phone)) {
        phoneErr.textContent = "Enter a valid Pakistani mobile number, e.g. 03001234567.";
        phoneErr.hidden = false; phoneInput.classList.add("invalid"); phoneInput.focus();
        errBox.textContent = "Please fix the highlighted field and try again.";
        return;
      }
      phoneErr.hidden = true; phoneInput.classList.remove("invalid");
      if (!f.customer || !f.address || !f.city) { errBox.textContent = "Please fill your name, address and city."; return; }
      // Wallet TID flow: when the owner has switched JazzCash/EasyPaisa ON
      // with an account number, the Transaction ID is required.
      let tid = "";
      if (tidCfg()) {
        tid = String(f.tid || "").trim();
        const tidErr = $("#tid-error");
        if (!/^[A-Za-z0-9]{8,20}$/.test(tid)) {
          if (tidErr) { tidErr.textContent = "Enter the Transaction ID from your payment (8–20 letters/numbers)."; tidErr.hidden = false; }
          if (tidInput) { tidInput.classList.add("invalid"); tidInput.focus(); }
          errBox.textContent = "Please add the Transaction ID for your wallet payment.";
          return;
        }
        if (tidErr) tidErr.hidden = true;
        if (tidInput) tidInput.classList.remove("invalid");
      }
      const btn = $("#place-order");
      btn.classList.add("loading"); btn.disabled = true; btn.textContent = "Placing order…";
      try {
        const address = f.address + ", " + f.city + (f.postal ? " (" + f.postal + ")" : "") + (f.phone2 ? " · Alt phone: " + f.phone2 : "");
        const r = await fetch("/api/orders", { method: "POST", headers: csrfHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ customer: f.customer, phone, email: f.email || "", address, payment: f.payment, tid, notes: f.notes || "", items: bag, discount_code: appliedCode }) });
        const d = await r.json();
        if (d.ok) {
          localStorage.removeItem("dz-bag"); localStorage.removeItem("dz-coupon"); localStorage.removeItem("dz-coupon-pct");
          location.href = "/order/" + d.code;
        } else {
          errBox.textContent = d.error || "Order failed. Please try again.";
          btn.classList.remove("loading"); btn.disabled = false; btn.textContent = "Place Order";
        }
      } catch {
        errBox.textContent = "Network error — your order was not placed. Check your connection and try again.";
        btn.classList.remove("loading"); btn.disabled = false; btn.textContent = "Place Order";
      }
    });
  }
}

/* ---------- Custom studio live preview (§14) ---------- */
const dColour = $("#d-colour"), dOpacity = $("#d-opacity");
if (dColour && dOpacity) {
  const update = () => {
    const suit = $("#d-suit");
    suit.querySelector("path").setAttribute("fill", dColour.value);
    suit.style.opacity = dOpacity.value / 100;
    $("#d-opacity-val").textContent = dOpacity.value + "%";
    $("#d-summary").textContent = `Colour ${dColour.value} · ${dOpacity.value}%`;
  };
  dColour.addEventListener("input", update); dOpacity.addEventListener("input", update); update();
  const reset = $("#d-reset");
  reset && reset.addEventListener("click", () => { dColour.value = "#0f5132"; dOpacity.value = 100; update(); toast("Design reset."); });
}
/* Chosen ready design persists (§14) */
if (location.pathname === "/custom" && !location.search.includes("design=")) {
  const saved = localStorage.getItem("dz-design");
  if (saved) location.replace("/custom?design=" + saved);
}

/* ---------- Size guide unit toggle (§17) ---------- */
(() => {
  const inBtn = $("#unit-in"), cmBtn = $("#unit-cm"), host = $("#sg-tables");
  if (!inBtn || !host) return;
  const tables = host.querySelectorAll("table");
  tables.forEach((t) => t.querySelectorAll("td").forEach((td) => { td.dataset.v = td.textContent; }));
  const convert = (txt, toCm) => txt.replace(/(\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))?/g, (m, a, b) => {
    const f = (n) => { const v = Number(n) * (toCm ? 2.54 : 1); return Math.round(v * 10) / 10; };
    return b ? f(a) + "–" + f(b) : String(f(a));
  });
  const setUnit = (cm) => {
    tables.forEach((t) => t.querySelectorAll("td").forEach((td, i) => { if (i % 5 !== 0) td.textContent = cm ? convert(td.dataset.v, true) : td.dataset.v; }));
    inBtn.setAttribute("aria-pressed", String(!cm)); cmBtn.setAttribute("aria-pressed", String(cm));
    inBtn.className = "btn small" + (cm ? " ghost" : ""); cmBtn.className = "btn small" + (cm ? "" : " ghost");
  };
  inBtn.addEventListener("click", () => setUnit(false));
  cmBtn.addEventListener("click", () => setUnit(true));
})();

/* ---------- Sale countdown (§3) ---------- */
const cd = $("#sale-countdown");
if (cd) {
  const ends = new Date(cd.dataset.ends).getTime();
  const tick = () => {
    let ms = ends - Date.now();
    if (ms <= 0) { cd.textContent = "Sale ended"; return; }
    const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, sec = Math.floor(ms / 1e3) % 60;
    cd.textContent = `${d}d ${h}h ${m}m ${sec}s left`;
    setTimeout(tick, 1000);
  };
  tick();
}

/* ---------- (v9) Custom estimate + SEO read-more ---------- */
const customForm = document.getElementById("custom-form");
if (customForm) {
  // Live estimate: cloth amount (panel-managed catalogue) + stitching
  // amount (chosen quality). Theme-colour fallback counts no cloth amount.
  const cfg = window.CUSTOMCFG || { cloths: {}, qualities: {} };
  const box = document.getElementById("estimate-box");
  const elCloth = document.getElementById("est-cloth");
  const elStitch = document.getElementById("est-stitch");
  const elTotal = document.getElementById("est-total");
  const elNote = document.getElementById("est-note");
  const qSel = customForm.querySelector('select[name="quality"]');
  const recalc = () => {
    if (!box) return;
    const chosen = customForm.querySelector('input[name="cloth_choice"]:checked');
    const clothAmt = chosen && cfg.cloths[chosen.value] ? Number(cfg.cloths[chosen.value]) || 0 : 0;
    const stitchAmt = qSel && cfg.qualities[qSel.value] ? Number(cfg.qualities[qSel.value]) || 0 : 0;
    if (elCloth) elCloth.textContent = fmt(clothAmt);
    if (elStitch) elStitch.textContent = fmt(stitchAmt);
    if (elTotal) elTotal.textContent = fmt(clothAmt + stitchAmt);
    if (elNote) elNote.textContent = chosen && chosen.value === "theme"
      ? "You picked a theme colour instead of a catalogue cloth, so no cloth amount is included — we will confirm the cloth price with you on the call."
      : "Estimate only — the final price is confirmed with you before stitching.";
  };
  customForm.addEventListener("change", recalc);
  recalc();
}
const seoBtn = document.getElementById("seo-more");
if (seoBtn) seoBtn.addEventListener("click", () => {
  const wrap = document.getElementById("seo-wrap");
  const open = wrap.classList.toggle("open");
  seoBtn.setAttribute("aria-expanded", open ? "true" : "false");
  seoBtn.textContent = open ? "Read less" : "Read more";
});

/* ---------- PWA ---------- */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; });
const installBtn = $("#install-btn");
if (installBtn) installBtn.addEventListener("click", async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; }
  else { const h = $("#install-hint"); if (h) h.textContent = "Use your browser menu (⋮) → “Install app” or “Add to Home screen”."; }
});
updateCounts();
