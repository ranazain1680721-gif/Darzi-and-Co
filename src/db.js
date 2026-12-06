import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = process.env.DB_PATH || join(root, "data", "store.db");
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0, sale_price INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'Suits', colour TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '', stock INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 0, rating_count INTEGER NOT NULL DEFAULT 0,
  sizes TEXT NOT NULL DEFAULT 'S,M,L,XL', active INTEGER NOT NULL DEFAULT 1,
  gender TEXT NOT NULL DEFAULT 'Men', season TEXT NOT NULL DEFAULT 'All Season',
  delivery TEXT NOT NULL DEFAULT 'free', delivery_charge INTEGER NOT NULL DEFAULT 0,
  cost_price INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL, customer TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT 'Cash on Delivery',
  items TEXT NOT NULL DEFAULT '[]', total INTEGER NOT NULL DEFAULT 0,
  discount_code TEXT NOT NULL DEFAULT '', discount_amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS custom_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  fabric TEXT NOT NULL DEFAULT '', colour TEXT NOT NULL DEFAULT '', opacity INTEGER NOT NULL DEFAULT 100,
  style TEXT NOT NULL DEFAULT '', measurements TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  design_id INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS discount_codes (
  code TEXT PRIMARY KEY, percent INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL, name TEXT NOT NULL DEFAULT 'Customer',
  rating INTEGER NOT NULL DEFAULT 5, comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ready_designs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL DEFAULT 0,
  image TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS page_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL, path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS search_misses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  term TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS order_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
  sent INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- (v9) Individual khata: one ledger per person (worker, supplier, customer,
-- the owner himself). Entries are Given / Received with a running balance.
CREATE TABLE IF NOT EXISTS persons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'Other',
  phone TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS khata_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL, entry_date TEXT NOT NULL DEFAULT (date('now')),
  kind TEXT NOT NULL DEFAULT 'given', amount INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Light migrations for databases created by older versions of this store.
const cols = db.prepare("PRAGMA table_info(products)").all().map((c) => c.name);
for (const [name, ddl] of [
  ["gender", "ALTER TABLE products ADD COLUMN gender TEXT NOT NULL DEFAULT 'Men'"],
  ["season", "ALTER TABLE products ADD COLUMN season TEXT NOT NULL DEFAULT 'All Season'"],
  ["delivery", "ALTER TABLE products ADD COLUMN delivery TEXT NOT NULL DEFAULT 'free'"],
  ["delivery_charge", "ALTER TABLE products ADD COLUMN delivery_charge INTEGER NOT NULL DEFAULT 0"],
  ["cost_price", "ALTER TABLE products ADD COLUMN cost_price INTEGER NOT NULL DEFAULT 0"],
  ["images", "ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT ''"],
]) if (!cols.includes(name)) db.exec(ddl);
const ccols = db.prepare("PRAGMA table_info(custom_requests)").all().map((c) => c.name);
if (!ccols.includes("design_id")) db.exec("ALTER TABLE custom_requests ADD COLUMN design_id INTEGER NOT NULL DEFAULT 0");
if (!ccols.includes("reference_image")) db.exec("ALTER TABLE custom_requests ADD COLUMN reference_image TEXT NOT NULL DEFAULT ''");
const ocols = db.prepare("PRAGMA table_info(orders)").all().map((c) => c.name);
if (!ocols.includes("notes")) db.exec("ALTER TABLE orders ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
if (!ocols.includes("source")) db.exec("ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'online'");
if (!ocols.includes("payment_status")) db.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT ''");
if (!ocols.includes("payment_tid")) db.exec("ALTER TABLE orders ADD COLUMN payment_tid TEXT NOT NULL DEFAULT ''");
if (!ocols.includes("delivery_charge")) db.exec("ALTER TABLE orders ADD COLUMN delivery_charge INTEGER NOT NULL DEFAULT 0");
if (!cols.includes("tag")) db.exec("ALTER TABLE products ADD COLUMN tag TEXT NOT NULL DEFAULT ''");
const dcols = db.prepare("PRAGMA table_info(discount_codes)").all().map((c) => c.name);
if (!dcols.includes("expires_at")) db.exec("ALTER TABLE discount_codes ADD COLUMN expires_at TEXT NOT NULL DEFAULT ''");
const vcols = db.prepare("PRAGMA table_info(page_views)").all().map((c) => c.name);
if (!vcols.includes("ua")) db.exec("ALTER TABLE page_views ADD COLUMN ua TEXT NOT NULL DEFAULT ''");
const acols = db.prepare("PRAGMA table_info(order_alerts)").all().map((c) => c.name);
if (!acols.includes("number")) db.exec("ALTER TABLE order_alerts ADD COLUMN number TEXT NOT NULL DEFAULT ''");
db.exec(`CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
// (v9) Light migrations: delivery cost actually paid to the courier (asked
// when an order is marked Delivered; a loss if the order is returned),
// partial payments on orders, expense categories, ready-design extra photos
// and the richer custom-request fields (cloth catalogue choice, structured
// measurements, design detail options, up to 3 reference photos).
if (!ocols.includes("delivery_cost")) db.exec("ALTER TABLE orders ADD COLUMN delivery_cost INTEGER NOT NULL DEFAULT 0");
if (!ocols.includes("amount_received")) db.exec("ALTER TABLE orders ADD COLUMN amount_received INTEGER NOT NULL DEFAULT 0");
const ecols = db.prepare("PRAGMA table_info(expenses)").all().map((c) => c.name);
if (!ecols.includes("category")) db.exec("ALTER TABLE expenses ADD COLUMN category TEXT NOT NULL DEFAULT 'Other'");
const rcols = db.prepare("PRAGMA table_info(ready_designs)").all().map((c) => c.name);
if (!rcols.includes("images")) db.exec("ALTER TABLE ready_designs ADD COLUMN images TEXT NOT NULL DEFAULT ''");
for (const [name, ddl] of [
  ["cloth_name", "ALTER TABLE custom_requests ADD COLUMN cloth_name TEXT NOT NULL DEFAULT ''"],
  ["cloth_colour", "ALTER TABLE custom_requests ADD COLUMN cloth_colour TEXT NOT NULL DEFAULT ''"],
  ["quality_name", "ALTER TABLE custom_requests ADD COLUMN quality_name TEXT NOT NULL DEFAULT ''"],
  ["estimate", "ALTER TABLE custom_requests ADD COLUMN estimate INTEGER NOT NULL DEFAULT 0"],
  ["details", "ALTER TABLE custom_requests ADD COLUMN details TEXT NOT NULL DEFAULT ''"],
  ["measurements_json", "ALTER TABLE custom_requests ADD COLUMN measurements_json TEXT NOT NULL DEFAULT ''"],
  ["reference_images", "ALTER TABLE custom_requests ADD COLUMN reference_images TEXT NOT NULL DEFAULT ''"],
]) if (!ccols.includes(name)) db.exec(ddl);

export function getSettings() {
  const out = {};
  for (const row of db.prepare("SELECT key, value FROM settings").all()) out[row.key] = row.value;
  return out;
}
export function setSetting(key, value) {
  db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(key, String(value ?? ""));
}
export const slugify = (s) =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";

// (v9) Owner-managed lists live as JSON in the settings table so the panel
// can edit them without code changes. These defaults apply on fresh stores
// (seed writes them) AND on older databases where the keys do not exist yet.
export const DEFAULT_QUALITIES = [
  { id: "q-standard", name: "Standard Stitching", price: 3000 },
  { id: "q-premium", name: "Premium Stitching", price: 5500 },
  { id: "q-handwork", name: "Hand-Work / Bridal Stitching", price: 12000 },
];
export const DEFAULT_CLOTH_CATALOGUE = [
  { id: "c-navy-wool", name: "Classic Wool Blend", colour_name: "Navy", colour: "#1f2a44", amount: 8500 },
  { id: "c-white-cotton", name: "Premium Cotton", colour_name: "White", colour: "#f2f2f2", amount: 4500 },
  { id: "c-maroon-velvet", name: "Velvet", colour_name: "Maroon", colour: "#6d071a", amount: 12000 },
  { id: "c-beige-ww", name: "Wash & Wear", colour_name: "Beige", colour: "#d6c7a8", amount: 3800 },
];
export const DEFAULT_DESIGN_OPTIONS = {
  "Neckline": ["Round Neck", "V-Neck", "Band Collar", "Notch Lapel", "Shawl Collar"],
  "Sleeve Style": ["Full Sleeve", "Half Sleeve", "Cuffed Sleeve", "Sleeveless (Waistcoat)"],
  "Button Type": ["Plastic Buttons", "Metal Buttons", "Fabric-Covered Buttons", "Wooden Buttons"],
};
export const DEFAULT_EXPENSE_CATEGORIES = ["Stitching", "Fabric", "Courier", "Rent", "Utilities", "Advertising", "Other"];
export const MEASUREMENT_FIELDS = [
  ["chest", "Chest"], ["shoulder", "Shoulder"], ["sleeve", "Sleeve Length"],
  ["shirt_length", "Shirt Length"], ["waist", "Waist"], ["hip", "Hip"],
  ["trouser_length", "Trouser Length"], ["neck", "Neck"],
];

// Read a JSON list setting; fall back to the default when missing/invalid.
export function listSetting(s, key, fallback) {
  try {
    const v = JSON.parse((s && s[key]) || "");
    return Array.isArray(v) && v.length ? v : fallback;
  } catch { return fallback; }
}
// Read a JSON object setting (e.g. design option groups).
export function objSetting(s, key, fallback) {
  try {
    const v = JSON.parse((s && s[key]) || "");
    return v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length ? v : fallback;
  } catch { return fallback; }
}
