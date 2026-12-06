import { db, setSetting, slugify, DEFAULT_QUALITIES, DEFAULT_CLOTH_CATALOGUE, DEFAULT_DESIGN_OPTIONS, DEFAULT_EXPENSE_CATEGORIES } from "./db.js";

// Starter catalogue wired to the store's own photo files in /public/images.
// The owner can edit, hide or delete every item from the Owner Panel and
// upload their own photos. Columns:
// name, price, sale_price, category, colour, image, stock, rating, reviews,
// gender, season, delivery ('free' | 'paid'), delivery_charge, cost_price, description
const PRODUCTS = [
  ["Classic Navy 3-Piece Suit", 28500, 22999, "3-Piece", "Navy", "/images/men-suit.jpg", 8, 5.0, 24, "Men", "Winter", "free", 0, 15000,
   "A timeless navy three-piece suit in breathable premium suiting fabric, with waistcoat and a clean modern fit. Delivery: FREE delivery on this suit."],
  ["Charcoal Waistcoat Set", 24500, 0, "Waistcoat Set", "Charcoal", "/images/men-waistcoat.webp", 6, 4.7, 18, "Men", "Winter", "free", 0, 16000,
   "Kurta shalwar with a tailored charcoal waistcoat — structured, properly finished, ready for Fridays, office and formal dinners. Delivery: FREE delivery on this suit."],
  ["Ivory Cotton Kurta Shalwar", 12999, 0, "Kurta Shalwar", "Ivory", "/images/men-summer.jpg", 10, 4.6, 12, "Men", "Summer", "paid", 250, 8000,
   "Lightweight ivory cotton kurta shalwar that stays crisp and cool through the hottest months. Delivery: Rs 250 on this suit."],
  ["White Wash & Wear Kurta", 9999, 8499, "Kurta Shalwar", "White", "/images/men-kurta.webp", 7, 4.4, 9, "Men", "Summer", "free", 0, 6000,
   "Easy-care wash & wear kurta in soft white — an everyday essential that never looks tired. Delivery: FREE delivery on this suit."],
  ["Maroon Velvet 3-Piece Suit", 12500, 9999, "3-Piece", "Maroon", "/images/women-winter.jpg", 3, 5.0, 27, "Women", "Winter", "free", 0, 6500,
   "Maroon velvet three-piece with gold embroidery, made for the wedding season and cold evenings. Delivery: FREE delivery on this suit. Only a few pieces left."],
  ["Emerald Hand-Work Suit", 18900, 15400, "3-Piece", "Emerald", "/images/women-winter.webp", 0, 4.9, 19, "Women", "Winter", "paid", 250, 11000,
   "Emerald hand-work suit with a hand-finished neckline and dupatta. Currently sold out — restock from the Owner Panel. Delivery: Rs 250 on this suit."],
  ["Mint Floral Lawn 3-Piece", 6800, 5780, "3-Piece", "Mint", "/images/women-summer.jpg", 12, 4.5, 14, "Women", "Summer", "free", 0, 3400,
   "Breathable lawn three-piece in a soft mint floral print — light, comfortable and ready to wear. Delivery: FREE delivery on this suit."],
  ["Pastel Chiffon Summer Suit", 8900, 0, "2-Piece", "Pastel", "/images/women-summer.webp", 5, 4.7, 11, "Women", "Summer", "free", 0, 5200,
   "Soft pastel chiffon suit with a flowing dupatta — formal without the heat. Delivery: FREE delivery on this suit."],
  ["Formal Trousers & Shirt Set", 7500, 0, "Trousers & Shirts", "Grey", "/images/trousers-shirts.webp", 9, 4.6, 8, "Men", "All Season", "paid", 200, 4500,
   "Formal trousers with a classic-fit shirt — the reliable everyday office pair. Delivery: Rs 200 on this set."],
  ["Emerald Custom Suit (Studio Sample)", 32000, 0, "Custom Sample", "Emerald", "/images/custom-emerald.jpg", 2, 5.0, 6, "Men", "All Season", "free", 0, 20000,
   "An emerald suit stitched in our own studio from a customer's design sketch — shown as a sample of our custom work. Delivery: FREE delivery on custom orders."],
  ["Black Embroidered Khaddar 3-Piece", 11500, 9200, "3-Piece", "Black", "/images/women-winter.webp", 9, 4.8, 21, "Women", "Winter", "free", 0, 5800,
   "Black khaddar three-piece with tonal embroidery on the neckline and sleeves — warm, formal and easy to wear all winter. Delivery: FREE delivery on this suit."],
  ["Rose Pink Festive Suit", 13900, 0, "2-Piece", "Rose Pink", "/images/designer-board.jpg", 6, 4.7, 13, "Women", "Winter", "paid", 250, 8200,
   "Rose pink festive two-piece with delicate hand-finished borders, made for dinners and family gatherings. Delivery: Rs 250 on this suit."],
  ["Mustard Printed Lawn Suit", 5900, 4720, "3-Piece", "Mustard", "/images/women-summer.jpg", 14, 4.5, 17, "Women", "Summer", "free", 0, 2900,
   "Sunny mustard lawn three-piece with a soft printed dupatta — light and breathable for everyday summer wear. Delivery: FREE delivery on this suit."],
  ["Sky Blue Cotton 2-Piece", 6400, 0, "2-Piece", "Sky Blue", "/images/women-summer.webp", 11, 4.6, 10, "Women", "Summer", "free", 0, 3300,
   "Sky blue cotton two-piece with a clean straight cut — cool, crisp and comfortable through the hottest months. Delivery: FREE delivery on this suit."],
  ["Deep Green Velvet Shawl Suit", 16800, 0, "3-Piece", "Deep Green", "/images/women-winter.jpg", 2, 4.9, 16, "Women", "Winter", "free", 0, 9900,
   "Deep green velvet suit with an embroidered shawl — a wedding-season favourite. Only a few pieces left. Delivery: FREE delivery on this suit."],
  ["Peach Chiffon Festive Suit", 9800, 7840, "2-Piece", "Peach", "/images/designer-design.webp", 7, 4.7, 12, "Women", "Summer", "paid", 250, 5600,
   "Peach chiffon festive suit with a flowing silhouette and soft sheen — formal without the heat. Delivery: Rs 250 on this suit."],
  ["Burgundy Wool-Blend 3-Piece", 13200, 0, "3-Piece", "Burgundy", "/images/women-winter.webp", 8, 4.8, 15, "Women", "Winter", "free", 0, 7600,
   "Burgundy wool-blend three-piece with woven borders — warm structure with a rich winter colour. Delivery: FREE delivery on this suit."],
  ["Black Kurta Shalwar with Waistcoat", 16900, 13520, "Waistcoat Set", "Black", "/images/men-waistcoat.webp", 6, 4.8, 20, "Men", "Winter", "free", 0, 10200,
   "Black kurta shalwar with a structured waistcoat — sharp for Fridays, weddings and formal evenings. Delivery: FREE delivery on this suit."],
  ["Olive Wash & Wear Kurta", 8900, 0, "Kurta Shalwar", "Olive", "/images/men-kurta.webp", 12, 4.5, 11, "Men", "Summer", "free", 0, 5200,
   "Olive wash & wear kurta that stays neat with almost no ironing — an everyday summer staple. Delivery: FREE delivery on this suit."],
  ["Grey Wool-Blend 3-Piece Suit", 26900, 0, "3-Piece", "Grey", "/images/men-suit.jpg", 3, 4.9, 14, "Men", "Winter", "paid", 300, 17400,
   "Grey wool-blend three-piece with a modern tailored fit — boardroom sharp, wedding ready. Only a few pieces left. Delivery: Rs 300 on this suit."],
  ["Beige Cotton Kurta Shalwar", 10999, 8799, "Kurta Shalwar", "Beige", "/images/men-summer.jpg", 9, 4.6, 9, "Men", "Summer", "paid", 250, 6400,
   "Beige cotton kurta shalwar in a soft neutral tone — light, breathable and easy to pair with any waistcoat. Delivery: Rs 250 on this suit."],
  ["Formal Dress Trousers — Charcoal", 4200, 0, "Trousers", "Charcoal", "/images/trousers-shirts.webp", 15, 4.6, 8, "Men", "All Season", "paid", 200, 2400,
   "Charcoal formal trousers with a clean flat-front cut — the reliable office pair. Delivery: Rs 200 on this item."],
  ["Slim-Fit Chino Trousers — Khaki", 4600, 3680, "Trousers", "Khaki", "/images/trousers-shirts.webp", 13, 4.5, 7, "Men", "All Season", "free", 0, 2600,
   "Khaki slim-fit chinos in soft cotton twill — smart casual for work and weekends. Delivery: FREE delivery on this item."],
  ["Black Formal Trousers", 4400, 0, "Trousers", "Black", "/images/trousers-shirts.webp", 16, 4.7, 10, "Men", "All Season", "paid", 200, 2500,
   "Black formal trousers with a crease that holds all day — pairs with every shirt you own. Delivery: Rs 200 on this item."],
  ["Classic White Formal Shirt", 3900, 0, "Shirts", "White", "/images/men-kurta.webp", 18, 4.6, 12, "Men", "All Season", "paid", 200, 2200,
   "Classic white formal shirt in breathable cotton — crisp collar, clean cuffs, everyday sharp. Delivery: Rs 200 on this item."],
  ["Blue Oxford Casual Shirt", 4500, 3600, "Shirts", "Blue", "/images/men-summer.jpg", 10, 4.5, 6, "Men", "Summer", "free", 0, 2500,
   "Blue oxford casual shirt with a button-down collar — smart with trousers, easy with jeans. Delivery: FREE delivery on this item."],
  ["Striped Office Shirt — Grey", 4100, 0, "Shirts", "Grey", "/images/men-waistcoat.webp", 12, 4.4, 5, "Men", "All Season", "paid", 200, 2300,
   "Grey striped office shirt in smooth cotton — a quiet, professional pattern for daily wear. Delivery: Rs 200 on this item."],
];

const SEO_ARTICLE = {
  slug: "buying-stitched-suits-online-in-pakistan",
  title: "Buying Stitched Suits Online in Pakistan — The Complete Darzi & Co Guide",
  excerpt: "Women's winter and summer suits, men's kurta shalwar and waistcoat sets, trousers, shirts, designer designs and custom tailoring — fabrics, sizing, delivery, COD and returns explained.",
  body: `Shopping for clothes online should be simple: you see a suit you love, the price is clear, the delivery terms are written in plain words, and the suit that arrives at your door looks exactly like the photo. That is the promise behind Darzi & Co — an online clothing store in Pakistan for stitched women's suits, men's kurta shalwar and waistcoat sets, trousers, shirts, designer designs and fully custom tailoring. This guide explains what we sell, how our winter and summer collections work, how custom designing orders are made, and how to choose the right size and fabric before you order — so your suit fits well the first time and you never have to guess.

Whether you are looking for an everyday lawn suit, a warm winter three-piece for a family dinner, a sharp waistcoat set for a wedding, or a one-of-a-kind outfit stitched from your own idea, this page walks you through everything: fabrics, seasons, sizing, delivery charges, cash on delivery, returns, and care tips that keep your clothes looking new for longer.

### Women's Stitched Suits — Winter and Summer Collections

Our women's collection is divided into two clear seasons, so you never waste time scrolling through the wrong fabrics. The Winter collection features warm, rich fabrics such as velvet, khaddar, wool blends and heavily embroidered three-piece suits — deep maroons, emerald greens and classic blacks with hand-worked necklines, borders and dupattas, made for the wedding season and cold evenings. The Summer collection is built around breathable lawn, cotton and chiffon suits in light floral prints and soft pastel shades that stay comfortable through the hottest months in Karachi, Lahore, Islamabad, Faisalabad, Multan and everywhere in between.

Every women's suit on Darzi & Co is sold ready to wear — fully stitched, finished and quality-checked before dispatch. Each product page shows real photos, the fabric name, available sizes, customer reviews, the sale price next to the original price, and a clear delivery line: either "FREE delivery on this suit" or the exact delivery charge. No hidden costs are added later at checkout.

[[figure:/images/women-winter.jpg|Women's Winter Collection — maroon velvet three-piece with gold embroidery. Photo from the store's own files.]]

### Men's Suits, Kurta Shalwar and Waistcoat Sets

The men's collection follows the same honest structure. For winter, you will find kurta shalwar sets with tailored waistcoats in navy, charcoal and deep seasonal colours — the kind of outfit that works for Friday prayers, office wear, mehndis and formal dinners alike. For summer, the focus shifts to lightweight cotton and wash-and-wear kurta shalwar in ivory, white and soft neutrals that stay crisp without feeling heavy. Waistcoat sets are stitched with proper structure and finishing, not the loose, unfinished stitching that disappoints so often in ready-made menswear.

Men's suits are listed with the same clarity as everything else in the store: size options, fabric details, a discount badge when the suit is on sale, a low-stock note when only a few pieces remain, and the delivery terms written on the card itself.

[[figure:/images/men-summer.jpg|Men's Summer Collection — ivory cotton kurta shalwar, light and crisp for hot weather. Photo from the store's own files.]]

### Trousers and Shirts — The Everyday Essentials

Alongside complete suits, Darzi & Co carries dedicated pages for trousers and shirts, because most wardrobes are built one reliable piece at a time. Our trousers range from formal cuts for office wear to comfortable everyday fits, and our shirts cover both classic formal styles and smart casual options. Each item can be filtered by size, colour and fabric, so you find your fit in seconds instead of scrolling through pages of unrelated products.

### Designer Designs — Exclusive Outfits, Made for You

The Designer Designs page is the heart of Darzi & Co. Here, our fashion designer publishes original designs — each with its own design number, large clear photos and a starting price. Ordering one is deliberately simple: open the design you like, tap "Order This Design", and send your size and measurements. Our tailoring team then makes that exact design for you, within the tailoring time stated on the design (typically 6–12 days depending on the hand-work involved). Because every designer piece is made to order, it is stitched for your body — not pulled off a rack and altered as an afterthought.

[[figure:/images/designer-board.jpg|Inside the design studio — sketches, fabric swatches and threads for the Designer Collection. Photo from the store's own files.]]

### Custom Designing — Your Idea, Our Tailoring

If you already have an outfit in mind — a photo from social media, a design you saw at a wedding, or an idea of your own — the Custom Designing page turns it into a real suit. In the Self-Made Design Studio you choose your colour, adjust the colour depth, watch a live preview of the suit update as you decide, and send your measurements. Add your measurements and send the request; our team reviews it, confirms the fabric and price with you, and stitches it to order. Custom orders carry free delivery, and because the suit is made from your own reference, what you receive matches what you imagined.

[[figure:/images/custom-emerald.jpg|Custom Designing — an emerald suit stitched from its design sketch, exactly as the customer approved it. Photo from the store's own files.]]

### How to Choose the Right Size

Wrong sizing is the single biggest cause of returns in online clothing shopping in Pakistan, so we take it seriously. Before ordering, measure a suit that already fits you well and compare it with the size chart on the product page. Keep these points in mind:

- Chest and shoulders first — a suit can be loosened at the waist far more easily than at the shoulders, so choose the size that fits your shoulders.
- Between two sizes? For embroidered and winter fabrics, choose the larger size; for lawn and cotton, your regular size is usually right.
- Check the size guide page — it lists chest, waist, shoulder and sleeve measurements for every size we sell.
- Custom orders — send your own measurements and the suit is stitched to them, removing the guesswork entirely.

### A Quick Fabric Guide — Winter vs Summer

Choosing the right fabric matters as much as choosing the right design. For winter, velvet, khaddar and wool-blend fabrics give warmth and a rich fall, and they carry heavy embroidery beautifully — ideal for weddings and evening wear. For summer, lawn is the most breathable choice for daily wear, cotton holds its shape well for office and semi-formal use, and chiffon dupattas add a formal touch without adding heat. Every product page names its fabric clearly, and the Winter and Summer tabs on each category page keep the two seasons completely separate.

### Delivery, Cash on Delivery and Returns

Darzi & Co delivers all over Pakistan, usually within 2–4 working days for ready-to-wear suits; custom and designer orders are dispatched after their stated tailoring time. Cash on delivery is available, so you pay when your order reaches your doorstep. Delivery terms are never a surprise: many suits carry free delivery, and where a charge applies it is written on the suit's own page before you order. After ordering, you can follow your suit on the Track Order page with your order code — from "Order Received" to "Delivered". If something is not right, easy returns within 7 days protect your purchase.

### How to Care for Your Suits

- Embroidered and velvet suits: dry clean only, and store them folded with the embroidery turned inward.
- Lawn and cotton: wash in cold water with similar colours, and dry in shade to keep prints bright.
- Waistcoats: hang on a wide hanger after every wear so the structure keeps its shape.
- Ironing: use a low-to-medium setting, and always iron embroidered areas from the reverse side.

### Frequently Asked Questions

**Does Darzi & Co deliver all over Pakistan?** Yes. Orders are delivered across Pakistan, usually within 2–4 working days. Some suits carry free delivery, and every product page states clearly whether delivery is free or what the delivery charge is.

**Is cash on delivery available?** Yes, cash on delivery is available, so you pay only when your suit reaches your doorstep.

**Can I get a suit stitched to my own measurements?** Yes. On the Custom Designing page you can pick a colour, set the colour depth and send your measurements. Our team stitches the suit to your size.

**How do I order a designer design?** Open the Designer Designs page, choose the design you like and tap "Order This Design". Send your size and measurements, and the design is tailored for you within the stated tailoring time.

**What if the size does not fit?** Check the size guide before ordering to reduce mistakes, and if something still is not right, easy returns are available within 7 days under the store's return policy.

From everyday lawn suits to wedding-season velvet, from a classic kurta shalwar to a designer outfit made only for you — Darzi & Co brings honest prices, clear delivery terms and proper tailoring together in one store. Browse the collections above, and when you find your suit, order with confidence: what you see is exactly what arrives.`,
};

const ARTICLES = [
  ["how-to-measure-yourself-for-a-suit", "How to Measure Yourself for a Perfect-Fitting Suit",
   "Chest, waist, shoulder, sleeve and inseam — a simple at-home guide with a tape measure.",
   "A great suit starts with honest measurements. Stand straight, breathe normally, and keep the tape snug but not tight.\n\n### Chest\nMeasure around the fullest part of your chest, under the arms.\n\n### Waist\nMeasure around your natural waistline, where your trousers sit.\n\n### Shoulder and Sleeve\nShoulder: from one shoulder bone to the other, across the back. Sleeve: from the shoulder bone down to your wrist.\n\n### Inseam\nFrom the crotch seam to the bottom of the ankle.\n\nWrite the numbers down and add them to your Custom Suit request — our tailors do the rest."],
  ["2-piece-vs-3-piece-suit", "2-Piece vs 3-Piece Suit: Which Should You Choose?",
   "The waistcoat changes everything. Here is when each style works best.",
   "A 2-piece suit (jacket and trousers) is lighter, simpler and perfect for office wear and warm weather.\n\nA 3-piece suit adds a waistcoat. It looks more formal, holds its shape better in photos, and is the classic choice for weddings and events.\n\nRule of thumb: if the event has a stage, a camera and a guest list — go 3-piece. For daily wear, 2-piece wins on comfort."],
  ["suit-care-guide", "Suit Care Guide: Make Your Suit Last for Years",
   "Rest it, brush it, store it right — five habits that double a suit's life.",
   "- Rest your suit at least 24 hours between wears so the fabric recovers.\n- Brush it after every wear with a soft clothes brush.\n- Always hang it on a wide wooden hanger — never a wire one.\n- Dry clean rarely; steam and air it instead.\n- Store it in a breathable garment bag, away from direct sunlight."],
];

const READY_DESIGNS = [
  ["Emerald Bridal Design", 45000, "/images/designer-design.webp", "Original designer piece with hand-finished detailing — made to your measurements in 8–12 days."],
  ["Studio Fabric Study No. 1", 28000, "/images/custom-fabric.webp", "A designer's fabric study turned into a made-to-order suit — pick this design and we stitch it for you."],
  ["Classic Hero Suit Design", 38000, "/images/hero-suit.webp", "Our signature tailored design from the design board — sharp shoulders, clean lines, made to order."],
];

const DEFAULT_SETTINGS = {
  store_name: "Darzi & Co.",
  tagline: "Suits tailored to you — ready-made and custom.",
  announcement: "Free delivery on selected suits — see each suit's delivery line",
  primary_colour: "#0f5132",
  accent_colour: "#198754",
  phone: "", email: "", address: "",
  seo_title: "Darzi & Co. — Stitched Suits, Kurta Shalwar, Designer Designs & Custom Tailoring in Pakistan",
  seo_description: "Shop stitched women's winter and summer suits, men's kurta shalwar and waistcoat sets, trousers, shirts and designer designs — or get a suit custom-tailored to your measurements. Cash on Delivery across Pakistan.",
  adsense_code: "",
  hero_title: "Perfectly Tailored Suits, Made for You",
  hero_text: "Premium fabrics, expert stitching and custom fitting — delivered across Pakistan.",
  admin_whatsapp: "",
  facebook_url: "", instagram_url: "", social_autopost: "0",
  sale_ends: "",
  page_women: "1", page_men: "1", page_trousers: "1", page_shirts: "1", page_designer: "1", page_custom: "1", page_articles: "1",
  wa_2fa: "1",
  pay_jazzcash_enabled: "0", pay_jazzcash_title: "", pay_jazzcash_number: "",
  pay_easypaisa_enabled: "0", pay_easypaisa_title: "", pay_easypaisa_number: "",
  pay_card_provider: "", pay_card_merchant_id: "", pay_card_api_key: "", pay_card_secret: "",
  wa_orders_number: "", wa_support_number: "", wa_cloud_phone_id: "", wa_cloud_token: "",
  // (v9) Custom Studio lists (JSON, editable in Owner Panel → Custom Studio)
  // and automatic Gmail backup settings.
  custom_qualities: JSON.stringify(DEFAULT_QUALITIES),
  cloth_catalogue: JSON.stringify(DEFAULT_CLOTH_CATALOGUE),
  design_options: JSON.stringify(DEFAULT_DESIGN_OPTIONS),
  expense_categories: JSON.stringify(DEFAULT_EXPENSE_CATEGORIES),
  backup_gmail: "", backup_app_password: "", backup_freq: "weekly", backup_on: "0",
  backup_last_sent: "", backup_last_status: "",
  svc_cod: "1", svc_card: "1", svc_bank: "1", svc_jazzcash: "1", svc_easypaisa: "1",
  svc_wa_float: "1", svc_newsletter: "1", svc_reviews: "1", svc_custom: "1", svc_ready_order: "1",
  seo_article_slug: SEO_ARTICLE.slug,
  privacy_text: `Your privacy matters to us. This policy explains what information Darzi & Co. collects when you shop with us, and how it is used.

### What we collect
When you place an order or send a custom suit request, we collect your name, phone number, email address (if you give one) and delivery address. We use these only to confirm, stitch, deliver and support your order. If you contact us on WhatsApp, your number is used to reply to you.

### What we never do
We never sell your personal information. We do not store your card, JazzCash or EasyPaisa passwords or PINs — payments by card or wallet are confirmed by your bank or wallet provider, and for Cash on Delivery you simply pay at your door.

### Cookies and advertising
This website uses a small amount of local storage in your browser to remember your shopping bag and wishlist. If Google AdSense ads are shown on this website, Google may use cookies to show ads based on your visits; you can control this in your Google ad settings.

### Your choices
You may ask us at any time — by phone, email or WhatsApp — what details we hold about you, or ask us to delete them. Contact details are on the Contact page.`,
  terms_text: `Welcome to Darzi & Co. By ordering from this website you agree to the following terms.

### Products and prices
All prices are in Pakistani Rupees (Rs) and include the price shown on the suit's page. Where a delivery charge applies, it is written on the suit's own page before you order — there are no hidden charges at checkout. Sale prices and discount codes apply only while they are shown as active.

### Orders
An order is confirmed when we call or message you to confirm it. Ready-to-wear suits are normally delivered within 2–4 working days across Pakistan. Custom and designer orders are stitched to order and take the tailoring time stated for that design (typically 6–12 days) before dispatch.

### Payment
We accept Cash on Delivery, bank transfer, JazzCash, EasyPaisa and debit/credit card. For prepaid methods, your order is dispatched after payment is confirmed.

### Returns and exchanges
If a suit does not fit or is not as described, you may return it within 7 days of delivery in its original, unworn condition (tags on, no perfume or wash marks) for an exchange or refund of the suit price. For hygiene and made-to-measure reasons, custom-stitched suits are exchanged for size correction rather than refunded, unless we made an error.

### Contact
Questions about an order? Use the Track Order page with your order code, or contact us from the Contact page.`,
  about_text: `Darzi & Co. is a Pakistani clothing store for stitched suits and honest tailoring.

We sell ready-to-wear women's winter and summer suits, men's kurta shalwar and waistcoat sets, trousers and shirts — and through our Designer Designs and Custom Designing pages, we stitch original designs and one-of-a-kind suits to your own measurements.

Our promise is simple: real photos, clear prices, delivery terms written on every suit before you order, and stitching we would be proud to wear ourselves. Every suit is quality-checked before it leaves our studio.

Thank you for shopping with us.`,
};

export function seed() {
  const count = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
  if (count > 0) return;
  const ins = db.prepare(`INSERT INTO products(slug,name,price,sale_price,category,colour,image,stock,rating,rating_count,gender,season,delivery,delivery_charge,cost_price,description)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const [name, price, sale, cat, colour, img, stock, rating, rc, gender, season, delivery, dcharge, cost, desc] of PRODUCTS)
    ins.run(slugify(name), name, price, sale, cat, colour, img, stock, rating, rc, gender, season, delivery, dcharge, cost, desc);
  const insA = db.prepare("INSERT INTO articles(slug,title,excerpt,body) VALUES(?,?,?,?)");
  insA.run(SEO_ARTICLE.slug, SEO_ARTICLE.title, SEO_ARTICLE.excerpt, SEO_ARTICLE.body);
  for (const a of ARTICLES) insA.run(...a);
  const insD = db.prepare("INSERT INTO ready_designs(name,price,image,description) VALUES(?,?,?,?)");
  for (const d of READY_DESIGNS) insD.run(...d);
  db.prepare("UPDATE products SET tag='Bestseller' WHERE slug='classic-navy-3-piece-suit'").run();
  db.prepare("UPDATE products SET tag='Wedding Season Pick' WHERE slug='maroon-velvet-3-piece-suit'").run();
  db.prepare("INSERT OR IGNORE INTO discount_codes(code,percent,active) VALUES('WELCOME10',10,1)").run();
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) setSetting(k, v);
}
