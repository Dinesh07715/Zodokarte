import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { CodeNotSent } from './code-not-sent.js';

const TIMEOUT_MS = 10_000;
/** How long Meta's answer about our settings is believed. */
const RECHECK_MS = { ready: 3_600_000, notReady: 60_000 };

/** From Meta's list of error codes: the number has no WhatsApp, or is not on a test number's list of recipients. */
const BAD_RECIPIENT = [131021, 131026, 131030];
/** Too many messages: altogether, for this app or account, or to this one number. */
const TOO_MANY = [4, 80007, 130429, 131048, 131056];

const refusal = z.object({ error: z.object({ code: z.number(), message: z.string().default('') }) });
const templates = z.object({
  data: z.array(z.object({ name: z.string(), language: z.string(), status: z.string(), category: z.string(), components: z.array(z.object({ type: z.string(), buttons: z.array(z.unknown()).optional() })).default([]) })),
});
const numbers = z.object({ data: z.array(z.object({ id: z.string() })) });
const accepted = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });

/** Meta refused, for a reason that trying again does not change. */
class MetaRefusal extends Error {
  constructor(
    readonly status: number,
    readonly code: number | null,
    reason: string,
  ) {
    // Never somebody's number in the log.
    super(`Meta answered ${status}, code ${code ?? 'none'}: ${reason.replace(/\d{6,}/g, '…')}`);
  }
}

/**
 * Sends sign-in codes with Meta's WhatsApp Cloud API, in an approved authentication template with a "copy code"
 * button. We make and check the code ourselves; Meta only carries it. The token never leaves this server.
 */
@Injectable()
export class WhatsAppOtpService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WhatsAppOtpService.name);
  private checked?: { isReady: boolean; until: number };
  private checking?: Promise<boolean>;

  constructor(@Inject(ENV) private readonly env: Env) {}

  private get isChosen(): boolean {
    return this.env.OTP_PROVIDER === 'whatsapp';
  }

  onApplicationBootstrap(): void {
    void this.isReady(); // So that the first visitor does not wait for it.
  }

  /** Whether Meta accepts our token and number, and has approved the template. Filled-in variables alone prove nothing. */
  async isReady(): Promise<boolean> {
    if (!this.isChosen) return false;
    if (this.checked && Date.now() < this.checked.until) return this.checked.isReady;
    this.checking ??= this.check().finally(() => (this.checking = undefined));
    return this.checked?.isReady ? true : this.checking;
  }

  private async check(): Promise<boolean> {
    let isReady: boolean;
    try {
      const problem = await this.findProblem();
      if (problem) this.logger.error(`Sign-in codes by WhatsApp are off: ${problem}`);
      isReady = !problem;
    } catch (error) {
      // Meta being out of reach for a moment says nothing about settings it accepted before.
      isReady = !(error instanceof MetaRefusal) && (this.checked?.isReady ?? false);
      if (error instanceof MetaRefusal) this.logger.error(`Sign-in codes by WhatsApp are off: ${error.message}`);
      else this.logger.warn('Meta could not be reached to check the WhatsApp settings');
      this.checked = { isReady, until: Date.now() + RECHECK_MS.notReady };
      return isReady;
    }
    this.checked = { isReady, until: Date.now() + (isReady ? RECHECK_MS.ready : RECHECK_MS.notReady) };
    return isReady;
  }

  private async findProblem(): Promise<string | null> {
    const { WHATSAPP_BUSINESS_ACCOUNT_ID: account, WHATSAPP_PHONE_NUMBER_ID: number, WHATSAPP_OTP_TEMPLATE_NAME: name = '', WHATSAPP_OTP_TEMPLATE_LANGUAGE: language } = this.env;
    const query = new URLSearchParams({ name, fields: 'name,language,status,category,components', limit: '100' });
    const [found, owned] = await Promise.all([
      this.call(`${account}/message_templates?${query.toString()}`).then((body) => templates.parse(body).data),
      this.call(`${account}/phone_numbers?fields=id&limit=100`).then((body) => numbers.parse(body).data),
    ]);
    if (!owned.some(({ id }) => id === number)) return 'WHATSAPP_PHONE_NUMBER_ID does not belong to WHATSAPP_BUSINESS_ACCOUNT_ID';
    const template = found.find((t) => t.name === name && t.language === language);
    if (!template) return `there is no template "${name}" in the language "${language}"`;
    if (template.category !== 'AUTHENTICATION') return `the template is of category ${template.category}, not AUTHENTICATION`;
    if (template.status !== 'APPROVED') return `the template is ${template.status}, not APPROVED`;
    if (template.components.find((c) => c.type === 'BUTTONS')?.buttons?.length !== 1) return 'the template has no "copy code" button';
    return null;
  }

  async send(phone: string, code: string): Promise<void> {
    const text = [{ type: 'text', text: code }];
    try {
      accepted.parse(
        await this.call(`${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phone.replace(/\D/g, ''),
          type: 'template',
          template: {
            name: this.env.WHATSAPP_OTP_TEMPLATE_NAME,
            language: { code: this.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE },
            // Once to read and once for the button that copies it, which Meta treats as a link.
            components: [
              { type: 'body', parameters: text },
              { type: 'button', sub_type: 'url', index: '0', parameters: text },
            ],
          },
        }),
      );
    } catch (error) {
      throw this.explain(error);
    }
  }

  private explain(error: unknown): CodeNotSent {
    if (!(error instanceof MetaRefusal)) {
      // It may still arrive, so the code stays valid and counts.
      this.logger.error(`A sign-in code may not have been sent: ${error instanceof z.ZodError ? 'unexpected answer from Meta' : 'Meta did not answer'}`);
      return new CodeNotSent(HttpStatus.SERVICE_UNAVAILABLE, 'WHATSAPP_FAILED', 'WhatsApp did not answer. If no code arrives, please try again in a minute.', true);
    }
    if (error.code !== null && BAD_RECIPIENT.includes(error.code)) {
      this.logger.warn(`Sign-in code not sent: ${error.message}`);
      return new CodeNotSent(HttpStatus.BAD_REQUEST, 'NOT_ON_WHATSAPP', 'We could not reach this number on WhatsApp. Please check it, and that it uses WhatsApp.', true);
    }
    this.logger.error(`Sign-in code not sent: ${error.message}`);
    if (error.status === 429 || (error.code !== null && TOO_MANY.includes(error.code))) {
      return new CodeNotSent(HttpStatus.SERVICE_UNAVAILABLE, 'WHATSAPP_BUSY', 'We cannot send codes at the moment. Please try again in a few minutes.', true);
    }
    // Our own settings: a token that ended, a template that was paused, a bill that was not paid. Look again before the next one.
    this.checked = undefined;
    return new CodeNotSent(HttpStatus.SERVICE_UNAVAILABLE, 'WHATSAPP_FAILED', 'We could not send the code. Please try again in a minute.', false);
  }

  private async call(path: string, body?: object): Promise<unknown> {
    const res = await fetch(`https://graph.facebook.com/${this.env.WHATSAPP_API_VERSION}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${this.env.WHATSAPP_ACCESS_TOKEN}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer: unknown = await res.json().catch(() => null);
    if (res.ok) return answer;
    const known = refusal.safeParse(answer).data?.error;
    if (res.status >= 500 && !known) throw new Error(`Meta answered ${res.status}`);
    throw new MetaRefusal(res.status, known?.code ?? null, known?.message ?? 'no reason given');
  }
}
