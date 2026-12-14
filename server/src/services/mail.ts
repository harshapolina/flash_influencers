import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { config } from "../config.js";

let transporterPromise: Promise<Transporter | null> | null = null;
let etherealUser: string | null = null;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function getTransporter(): Promise<Transporter | null> {
  if (!transporterPromise) {
    transporterPromise = (async () => {
      // MAIL_TRANSPORT=none: no outbound mail at all (tests, local previews). Codes are logged instead.
      if (process.env.MAIL_TRANSPORT === "none") return null;
      if (config.smtp.host && config.smtp.user && config.smtp.pass) {
        const transport = nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.port === 465,
          auth: {
            user: config.smtp.user,
            pass: config.smtp.pass,
          },
        });
        await withTimeout(transport.verify(), 10000, "SMTP verify");
        console.log(`[mail] SMTP ready (${config.smtp.host})`);
        return transport;
      }

      try {
        const testAccount = await withTimeout(
          nodemailer.createTestAccount(),
          12000,
          "Ethereal createTestAccount",
        );
        etherealUser = testAccount.user;
        console.log(`[mail] Using Ethereal test inbox: ${testAccount.user}`);
        return nodemailer.createTransport({
          host: testAccount.smtp.host,
          port: testAccount.smtp.port,
          secure: testAccount.smtp.secure,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass,
          },
        });
      } catch (error) {
        console.warn(
          "[mail] No SMTP configured and Ethereal unavailable. OTPs will be logged to console only.",
          error instanceof Error ? error.message : error,
        );
        return null;
      }
    })().catch((error) => {
      console.warn("[mail] transporter init failed:", error);
      return null;
    });
  }
  return transporterPromise;
}

export async function sendOtpEmail(to: string, code: string, purpose: "verify" | "login") {
  console.log(`[mail] OTP for ${to} (${purpose}): ${code}`);
  const transporter = await getTransporter();
  if (!transporter) {
    return {
      messageId: "console-only",
      previewUrl: undefined,
      etherealUser: undefined,
      delivered: false,
    };
  }

  const action = purpose === "login" ? "sign in to" : "verify your email for";
  const subject = `${code} is your TheHype code`;
  const from = config.smtp.from || "TheHype <hello@editcomedia.com>";

  const info = await withTimeout(
    transporter.sendMail({
      from,
      to,
      subject,
      text: `Your TheHype code is ${code}\n\nUse it to ${action} TheHype. It expires in 5 minutes.\n\nIf you didn't ask for this code, you can ignore this email. Someone may have typed your address by mistake.\n\nTheHype · hello@editcomedia.com`,
      html: emailLayout({
        preheader: `${code} is your code. It expires in 5 minutes.`,
        heading: "Your sign-in code",
        body: `<p style="margin:0 0 24px;">Use this code to ${action} TheHype. It expires in <b>5 minutes</b>.</p>
          <div style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#0d0e13;background:#f3f0ff;border:1px solid #e1dbff;border-radius:14px;padding:18px 0;text-align:center;">${code}</div>
          <p style="margin:24px 0 0;color:#6b6f7b;font-size:13px;line-height:20px;">Didn't ask for this code? You can ignore this email. Someone may have typed your address by mistake, and nothing changes without the code.</p>`,
      }),
    }),
    15000,
    "sendMail",
  );

  const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;
  if (previewUrl) console.log(`[mail] OTP preview for ${to}: ${previewUrl}`);
  else console.log(`[mail] OTP emailed to ${to} (messageId=${info.messageId})`);

  return {
    messageId: info.messageId,
    previewUrl,
    etherealUser: etherealUser || undefined,
    delivered: true,
  };
}

/**
 * One look for every TheHype email: white card on a soft grey page, ink wordmark, lavender accent,
 * table layout and inline styles so Gmail, Outlook and Apple Mail all render it the same.
 */
function emailLayout({ preheader, heading, body }: { preheader: string; heading: string; body: string }) {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>TheHype</title></head>
<body style="margin:0;padding:0;background:#f5f5f7;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;">
    <tr><td align="center" style="padding:40px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        <tr><td style="padding:0 4px 20px;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#b5a6f8;margin-right:8px;vertical-align:middle;"></span><span style="font-size:20px;font-weight:800;letter-spacing:-0.4px;color:#0d0e13;vertical-align:middle;">TheHype</span>
        </td></tr>
        <tr><td style="background:#ffffff;border-radius:20px;padding:36px 32px;border:1px solid #ececf1;">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.3px;color:#0d0e13;">${heading}</h1>
          <div style="font-size:15px;line-height:23px;color:#3b3e48;">${body}</div>
        </td></tr>
        <tr><td style="padding:20px 4px 0;font-size:12px;line-height:18px;color:#8b8e99;">
          TheHype connects brands with creators for shoots and collaborations.<br>
          Questions? Reply to this email or write to <a href="mailto:hello@editcomedia.com" style="color:#5b48d6;text-decoration:none;">hello@editcomedia.com</a>.<br>
          &copy; ${year} TheHype
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/**
 * Plain transactional email (account status, admin invites). Retries transient failures
 * up to `attempts` times. Returns whether it was delivered; never throws.
 */
export async function sendMail(
  to: string,
  subject: string,
  text: string,
  opts: { attempts?: number; link?: { href: string; label: string } } = {},
) {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const transporter = await getTransporter();
  if (!transporter) return { delivered: false, attempts: 0, error: "no mail transport configured" };
  const from = config.smtp.from || "TheHype <hello@editcomedia.com>";
  const linkHtml = opts.link
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0;"><tr><td style="background:#0d0e13;border-radius:12px;"><a href="${escapeHtml(opts.link.href)}" style="display:inline-block;padding:13px 22px;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none;">${escapeHtml(opts.link.label)}</a></td></tr></table>`
    : "";
  let lastError = "";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const info = await withTimeout(
        transporter.sendMail({
          from,
          to,
          subject,
          text: opts.link ? `${text}\n\n${opts.link.label}: ${opts.link.href}` : text,
          html: emailLayout({
            preheader: text.split("\n")[0].slice(0, 120),
            heading: escapeHtml(subject),
            body: `<p style="margin:0;white-space:pre-line;">${escapeHtml(text)}</p>${linkHtml}`,
          }),
        }),
        15000,
        "sendMail",
      );
      const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;
      if (previewUrl) console.log(`[mail] preview: ${previewUrl}`);
      return { delivered: true, attempts: attempt, previewUrl };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
  return { delivered: false, attempts, error: lastError };
}
