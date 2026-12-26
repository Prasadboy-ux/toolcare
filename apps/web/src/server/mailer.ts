import nodemailer, { type Transporter } from 'nodemailer';
import { getEnv } from './env';
import { getLogger } from './logger';

/**
 * Local SMTP mailer (TRD §1, NOTIFICATION_DESIGN.md §4, §6).
 * In local dev/testing points strictly at Mailpit or scripts/smtp-capture.mjs (127.0.0.1:1025).
 * Never logs tokens, passwords, or email body secrets.
 */

export interface OutboundEmail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

let cachedTransport: Transporter | undefined;

function getTransport(): Transporter {
  if (!cachedTransport) {
    const env = getEnv();
    cachedTransport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      ...(env.SMTP_USER && env.SMTP_PASSWORD
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
        : {}),
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
  }
  return cachedTransport;
}

export function resetMailTransport(): void {
  cachedTransport = undefined;
}

export async function sendEmail(mail: OutboundEmail): Promise<void> {
  const env = getEnv();
  const transport = getTransport();
  await transport.sendMail({
    from: env.SMTP_FROM,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
  getLogger().info({ subject: mail.subject }, 'outbound email queued to SMTP');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderEmailTemplate(params: {
  companyName: string;
  heading: string;
  bodyLines: readonly string[];
  actionLabel?: string;
  actionUrl?: string;
  footer?: string;
}): { text: string; html: string } {
  const textParts = [params.heading, '', ...params.bodyLines];
  if (params.actionLabel && params.actionUrl) {
    textParts.push('', `${params.actionLabel}: ${params.actionUrl}`);
  }
  textParts.push('', params.footer ?? `${params.companyName} — ToolCare`);

  const htmlParagraphs = params.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;color:#172033;font-size:14px;line-height:1.5;">${escapeHtml(line)}</p>`,
    )
    .join('');
  const ctaHtml =
    params.actionLabel && params.actionUrl
      ? `<p style="margin:20px 0;"><a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background:#4169F5;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:8px;">${escapeHtml(params.actionLabel)}</a></p>`
      : '';

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#F5F7FA;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E8ECF2;border-radius:12px;padding:24px;">
      <p style="margin:0 0 8px;color:#4B5568;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(params.companyName)}</p>
      <h1 style="margin:0 0 16px;color:#172033;font-size:20px;line-height:1.25;">${escapeHtml(params.heading)}</h1>
      ${htmlParagraphs}
      ${ctaHtml}
      <hr style="border:0;border-top:1px solid #E8ECF2;margin:20px 0;" />
      <p style="margin:0;color:#4B5568;font-size:12px;">${escapeHtml(params.footer ?? `${params.companyName} — ToolCare`)}</p>
    </div>
  </body>
</html>`;

  return { text: textParts.join('\n'), html };
}
