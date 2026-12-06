// (v9) Automatic backup to Gmail — a small, zero-dependency SMTP client.
// Gmail accepts mail over implicit TLS on port 465 with an "App Password"
// (Google Account → Security → 2-Step Verification → App passwords). The
// app password is stored ONLY in this store's own settings table; it is
// never rendered back into a page. Sending is honest: any failure (wrong
// app password, no network, Gmail refusing) is reported to the caller —
// nothing is ever faked as sent.
import { connect as tlsConnect } from "node:tls";

const b64 = (buf) => Buffer.from(buf).toString("base64");
const wrap76 = (str) => str.replace(/.{76}(?=.)/g, "$&\r\n");

// One SMTP conversation over TLS. Resolves {sent:true} or
// {sent:false, reason} — never throws.
export function sendSmtpMail({ user, pass, from, to, subject, text, attachments = [], timeoutMs = 25000 }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; try { sock.destroy(); } catch {} resolve(r); } };
    let sock;
    try {
      sock = tlsConnect({ host: "smtp.gmail.com", port: 465, servername: "smtp.gmail.com", timeout: timeoutMs });
    } catch { return resolve({ sent: false, reason: "connect-failed" }); }
    sock.setTimeout(timeoutMs, () => finish({ sent: false, reason: "timeout" }));
    sock.on("error", (e) => finish({ sent: false, reason: "network-" + (e.code || "error") }));

    let buf = "", step = 0, mailData = "";
    const expect = (code) => buf.startsWith(String(code));
    const send = (line) => sock.write(line + "\r\n");
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      // Wait for a complete reply (final line "NNN " — not "NNN-").
      const m = buf.match(/^(\d{3}) /m);
      if (!m) { if (!/^\d{3}-/m.test(buf)) return; buf = ""; return; }
      const code = m[1];
      const reply = buf; buf = "";
      try {
        if (step === 0) { // greeting
          if (code !== "220") return finish({ sent: false, reason: "smtp-greeting-" + code });
          step = 1; send("EHLO darzi-co-store");
        } else if (step === 1) { // EHLO ok
          if (code !== "250") return finish({ sent: false, reason: "smtp-ehlo-" + code });
          step = 2; send("AUTH LOGIN");
        } else if (step === 2) { // username prompt
          if (code !== "334") return finish({ sent: false, reason: "smtp-auth-" + code });
          step = 3; send(b64(user));
        } else if (step === 3) { // password prompt
          if (code !== "334") return finish({ sent: false, reason: "smtp-auth-user-" + code });
          step = 4; send(b64(pass));
        } else if (step === 4) { // authenticated?
          if (code !== "235") return finish({ sent: false, reason: "auth-rejected-" + code + " (check the Gmail address and App Password)" });
          step = 5; send(`MAIL FROM:<${from}>`);
        } else if (step === 5) {
          if (code !== "250") return finish({ sent: false, reason: "smtp-from-" + code });
          step = 6; send(`RCPT TO:<${to}>`);
        } else if (step === 6) {
          if (code !== "250" && code !== "251") return finish({ sent: false, reason: "smtp-rcpt-" + code });
          step = 7; send("DATA");
        } else if (step === 7) {
          if (code !== "354") return finish({ sent: false, reason: "smtp-data-" + code });
          step = 8; sock.write(mailData + "\r\n.\r\n");
        } else if (step === 8) {
          if (code !== "250") return finish({ sent: false, reason: "smtp-send-" + code });
          try { send("QUIT"); } catch {}
          return finish({ sent: true });
        }
      } catch { finish({ sent: false, reason: "smtp-error" }); }
      void reply;
    });

    // Build the MIME message up-front (multipart/mixed, base64 parts).
    const boundary = "darzi-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    const parts = [
      `From: ${from}`, `To: ${to}`, `Subject: ${subject}`,
      "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${boundary}"`, "",
      `--${boundary}`, 'Content-Type: text/plain; charset="utf-8"', "Content-Transfer-Encoding: base64", "",
      wrap76(b64(text)),
    ];
    for (const a of attachments) {
      parts.push(
        `--${boundary}`,
        `Content-Type: ${a.type || "application/octet-stream"}; name="${a.filename}"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${a.filename}"`, "",
        wrap76(b64(a.data)),
      );
    }
    parts.push(`--${boundary}--`);
    mailData = parts.join("\r\n");
  });
}

// Send the store backup (database file + JSON export) to the owner's Gmail.
export async function sendBackupEmail(s, { dbBuffer, jsonText }) {
  const to = String(s.backup_gmail || "").trim();
  const pass = String(s.backup_app_password || "");
  if (!to) return { sent: false, reason: "no-gmail-address" };
  if (!pass) return { sent: false, reason: "no-app-password" };
  const day = new Date().toISOString().slice(0, 10);
  return sendSmtpMail({
    user: to, pass, from: to, to,
    subject: `${s.store_name || "Darzi & Co."} — store backup ${day}`,
    text: `Hello,\n\nAttached is the automatic backup of your store (${s.store_name || "Darzi & Co."}) for ${day}:\n\n- darzi-co-backup.db — the full store database (suits, orders, accounts, khata, settings).\n- darzi-co-export.json — the same data in readable form.\n\nKeep this email safe. To restore, follow the Backup page steps in your Owner Panel.\n`,
    attachments: [
      { filename: "darzi-co-backup.db", type: "application/octet-stream", data: dbBuffer },
      { filename: "darzi-co-export.json", type: "application/json", data: Buffer.from(jsonText, "utf8") },
    ],
  });
}
