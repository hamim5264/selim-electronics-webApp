import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { CourierHttp } from "../couriers/http.js";

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare Turnstile: keeps scripts from sending codes and placing orders. Off while no key is set (development). */
@Injectable()
export class Captcha {
  private readonly log = new Logger("Captcha");
  constructor(@Inject(ENV) private readonly env: Env, @Inject(CourierHttp) private readonly http: CourierHttp) {}

  async check(token: string | undefined, ip: string | undefined): Promise<void> {
    if (!this.env.TURNSTILE_SECRET) return;
    const refuse = () => new AppError("validation_failed", "We couldn't check that you're a person. Reload the page and try again.", { reason: "captcha" });
    if (!token) throw refuse();
    let ok: boolean;
    try {
      const a = await this.http.send({ method: "POST", url: VERIFY, headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ secret: this.env.TURNSTILE_SECRET, response: token, ...(ip ? { remoteip: ip } : {}) }).toString() });
      ok = (a.json as { success?: boolean } | undefined)?.success === true;
    } catch {
      // Cloudflare is down: the limits per number and address still hold, and a shop must be able to sell.
      this.log.error("Turnstile can't be reached");
      noteProblem({ source: "server", place: "Checkout: person check", err: "Cloudflare Turnstile can't be reached" });
      return;
    }
    if (!ok) throw refuse();
  }
}
