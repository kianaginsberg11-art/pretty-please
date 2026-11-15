import "server-only";
import { describeNotification } from "@pp/core";

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** One notification as an email, using the same words as the app. */
export function notificationEmail(n: { email: string; first_name: string | null; type: string; payload: Record<string, unknown> }, siteUrl: string): OutgoingEmail {
  const c = describeNotification({ type: n.type, payload: n.payload });
  const link = new URL(c.href, siteUrl).toString();
  const settings = new URL("/settings/notifications", siteUrl).toString();
  const hi = n.first_name ? `Hi ${n.first_name},` : "Hi,";
  const text = `${hi}\n\n${c.title}\n${c.body}\n\n${c.action}: ${link}\n\n—\nPretty Please\nChoose which emails you get: ${settings}`;
  const html = `<!doctype html><html><body style="margin:0;background:#FBF7F3;font-family:Inter,Helvetica,Arial,sans-serif;color:#2B2A2E">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#FFFFFF;border:1px solid #E8DFD7;border-radius:16px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 8px;font-family:Georgia,serif;font-size:20px;font-weight:600;color:#A84D5D">pretty please</td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;line-height:1.5">${esc(hi)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:18px;font-weight:600;line-height:1.35">${esc(c.title)}</td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;line-height:1.55;color:#4A474F">${esc(c.body)}</td></tr>
<tr><td style="padding:24px 28px 28px"><a href="${esc(link)}" style="display:inline-block;background:#A84D5D;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">${esc(c.action)}</a></td></tr>
</table>
<p style="max-width:520px;font-size:12px;line-height:1.5;color:#6B6670;margin:16px auto 0">You're getting this because you have a Pretty Please account. <a href="${esc(settings)}" style="color:#6B6670">Choose which emails you get</a>.</p>
</td></tr></table></body></html>`;
  return { to: n.email, subject: c.title, html, text };
}

/**
 * Sends with Resend when EMAIL_API_KEY is set, or SMTP when SMTP_URL is set
 * (smtp://user:pass@host:port). With neither, emails are only logged, so
 * development never sends real mail by accident.
 */
export async function sendEmail(mail: OutgoingEmail): Promise<{ ok: boolean; via: string; error?: string }> {
  const from = process.env.EMAIL_FROM || "Pretty Please <hello@example.com>";
  if (process.env.EMAIL_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.EMAIL_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
    });
    return res.ok ? { ok: true, via: "resend" } : { ok: false, via: "resend", error: `${res.status} ${await res.text()}` };
  }
  if (process.env.SMTP_URL) {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport(process.env.SMTP_URL);
    try {
      await transport.sendMail({ from, to: mail.to, subject: mail.subject, html: mail.html, text: mail.text });
      return { ok: true, via: "smtp" };
    } catch (e) {
      return { ok: false, via: "smtp", error: e instanceof Error ? e.message : String(e) };
    }
  }
  console.info(`[email:log] to=${mail.to.replace(/(^.).*(@.*$)/, "$1…$2")} subject="${mail.subject}"`);
  return { ok: true, via: "log" };
}
