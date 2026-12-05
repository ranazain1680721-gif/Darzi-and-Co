// WhatsApp helpers: Cloud API sending (optional) + wa.me link builders.
// Sending through the official WhatsApp Cloud API only happens when the
// owner has connected it — either by pasting the Phone Number ID + Access
// Token in Owner Panel → WhatsApp (stored in settings), or by setting the
// WHATSAPP_TOKEN and WHATSAPP_PHONE_ID environment variables on the host.
// Without credentials nothing is faked: the app falls back to on-screen
// codes and one-tap wa.me links (see README).

// Credentials: panel settings win, environment variables are the fallback.
export const cloudCreds = (s = {}) => ({
  token: String(s.wa_cloud_token || "").trim() || process.env.WHATSAPP_TOKEN || "",
  phoneId: String(s.wa_cloud_phone_id || "").trim() || process.env.WHATSAPP_PHONE_ID || "",
});
export const cloudConfigured = (s = {}) => {
  const c = cloudCreds(s);
  return Boolean(c.token && c.phoneId);
};

// Normalise a Pakistani / international number to digits-only intl format.
export function waNumber(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "92" + d.slice(1);
  return d;
}

export async function sendWhatsApp(s, toRaw, text) {
  const c = cloudCreds(s);
  if (!c.token || !c.phoneId) return { sent: false, reason: "not-configured" };
  const to = waNumber(toRaw);
  if (!to) return { sent: false, reason: "no-number" };
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${c.phoneId}/messages`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${c.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: String(text).slice(0, 1000) } }),
    });
    if (!r.ok) return { sent: false, reason: "api-" + r.status };
    return { sent: true };
  } catch {
    return { sent: false, reason: "network-error" };
  }
}

export const waLink = (numberRaw, text) =>
  `https://wa.me/${waNumber(numberRaw)}?text=${encodeURIComponent(text)}`;
