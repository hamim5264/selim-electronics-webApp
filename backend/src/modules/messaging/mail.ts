import { Injectable, Logger } from "@nestjs/common";
import type { Env } from "../../config/env.js";

export type Mail = { to: string; subject: string; /** plain text; one paragraph per line */ text: string; /** a button under the text */ link?: { href: string; label: string } };
/** Sends email: invitations, password codes, notices. */
export interface Mailer {
  readonly live: boolean;
  /** `ref` makes a repeated call the same email. */
  send(mail: Mail, ref?: string): Promise<void>;
}
export const MAILER = Symbol("MAILER");

/** Local development: nothing leaves the machine. */
@Injectable()
export class ConsoleMailer implements Mailer {
  readonly live = false;
  private readonly log = new Logger("Mail");
  async send(): Promise<void> {
    this.log.log("Email not sent (console mailer)");
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const mailHtml = (m: Mail): string =>
  `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#1c1b1a;line-height:1.5">${m.text.split("\n").filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("")}${m.link ? `<p><a href="${esc(m.link.href)}" style="display:inline-block;padding:10px 16px;background:#1c1b1a;color:#fff;text-decoration:none;border-radius:8px">${esc(m.link.label)}</a></p><p style="font-size:13px;color:#666">${esc(m.link.href)}</p>` : ""}</body></html>`;

/** Resend (https://resend.com/docs/api-reference/emails/send-email). MAIL_FROM's domain must be verified there. */
export class ResendMailer implements Mailer {
  readonly live = true;
  constructor(private readonly env: Env) {}

  async send(m: Mail, ref?: string): Promise<void> {
    const res = await fetch(`${this.env.MAIL_API_URL ?? "https://api.resend.com"}/emails`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${this.env.RESEND_API_KEY}`, "content-type": "application/json", ...(ref ? { "idempotency-key": ref } : {}) },
      body: JSON.stringify({ from: this.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text + (m.link ? `\n\n${m.link.label}: ${m.link.href}` : ""), html: mailHtml(m) }),
    });
    if (!res.ok) throw new Error(`The email service answered ${res.status}`);
  }
}
