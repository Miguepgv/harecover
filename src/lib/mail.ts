import nodemailer from "nodemailer";

export type MailSettings = {
  from_name: string;
  from_email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_password: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderMail(input: {
  body: string;
  privacy?: string;
  button?: { href: string; label: string };
}): { text: string; html: string } {
  const privacy = input.privacy?.trim() ?? "";
  const text = [input.body.trim(), privacy].filter(Boolean).join("\n\n");
  const paragraphs = escapeHtml(input.body.trim())
    .split(/\n{2,}/)
    .map(
      (part) =>
        `<p style="margin:0 0 12px;">${part.replaceAll("\n", "<br>")}</p>`,
    )
    .join("");
  const button = input.button
    ? `<p style="margin:18px 0;"><a href="${escapeHtml(input.button.href)}" style="display:inline-block;background:#0f3d3a;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600;">${escapeHtml(input.button.label)}</a></p>`
    : "";
  const foot = privacy
    ? `<p style="margin-top:28px;color:#66716c;font-size:12px;line-height:1.45;">${escapeHtml(privacy).replaceAll("\n", "<br>")}</p>`
    : "";
  return {
    text,
    html: `<div style="font-family:Georgia,serif;color:#1c2421;font-size:16px;line-height:1.5;">${paragraphs}${button}${foot}</div>`,
  };
}

export async function sendMail(
  settings: MailSettings,
  message: { to: string; subject: string; text: string; html?: string },
): Promise<{ sent: true } | { sent: false; reason: string }> {
  if (!settings.from_email.trim() || !settings.smtp_host.trim()) {
    return {
      sent: false,
      reason: "Falta el correo de envío o el servidor. Se configura en Reservas online.",
    };
  }
  const from = settings.from_name.trim()
    ? `"${settings.from_name.trim().replaceAll('"', "")}" <${settings.from_email.trim()}>`
    : settings.from_email.trim();
  try {
    const transport = nodemailer.createTransport({
      host: settings.smtp_host.trim(),
      port: settings.smtp_port || 587,
      secure: settings.smtp_port === 465,
      auth: settings.smtp_user.trim()
        ? { user: settings.smtp_user.trim(), pass: settings.smtp_password }
        : undefined,
    });
    await transport.sendMail({
      from,
      replyTo: settings.from_email.trim(),
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { sent: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "No se pudo enviar el correo";
    return { sent: false, reason };
  }
}
