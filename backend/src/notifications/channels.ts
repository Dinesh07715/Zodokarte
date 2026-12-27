import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { NotificationChannel } from '../generated/prisma/client.js';
import { escape } from './escape.js';
import { variablesIn, type Variables } from './events.js';
import { invoiceHtml, invoiceText, type Invoice } from './invoice.js';
import { sendMsg91Flow } from './msg91.js';
import { ProviderRefusal } from './provider-refusal.js';

/** Fixed when the message is queued, so that history shows what was really sent. */
export interface Message {
  subject: string;
  text: string;
  /** The wording with its {{variables}}. */
  template: string;
  /** Name of the wording approved by WhatsApp or, for SMS, MSG91's flow id. */
  providerTemplateId: string | null;
  variables: Variables;
  /** Set out below the text of an email. */
  invoice?: Invoice;
}
export type ChannelMode = 'LIVE' | 'LOG' | 'OFF';

/** Marks messages that were only written to the development log. */
export const LOGGED = 'log_';

/** The three ways out. Each returns the provider's id for the message. */
@Injectable()
export class Channels {
  private readonly logger = new Logger(Channels.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  mode(channel: NotificationChannel): ChannelMode {
    const provider = { EMAIL: this.env.EMAIL_PROVIDER, WHATSAPP: this.env.WHATSAPP_PROVIDER, SMS: this.env.SMS_PROVIDER }[channel];
    return provider === 'none' ? 'OFF' : provider === 'console' ? 'LOG' : 'LIVE';
  }

  /** `id` is ours and stays the same when a message is tried again. */
  async send(channel: NotificationChannel, id: string, recipient: string, message: Message): Promise<string | null> {
    const mode = this.mode(channel);
    if (mode === 'OFF') throw new ProviderRefusal(`${channel} is not connected`);
    if (mode === 'LOG') {
      this.logger.log(`Development ${channel} to ${recipient}, not sent:\n${message.text}`);
      return LOGGED + randomUUID();
    }
    if (channel === 'EMAIL') return this.email(id, recipient, message);
    if (!message.providerTemplateId) throw new ProviderRefusal('The approved template is missing');
    if (channel === 'SMS') return sendMsg91Flow(this.env, message.providerTemplateId, recipient, pick(message));
    return this.whatsapp(recipient, message, message.providerTemplateId);
  }

  private async email(id: string, to: string, { subject, text, invoice }: Message): Promise<string> {
    const body = { from: this.env.EMAIL_FROM, to: [to], subject, text: invoice ? `${text}\n\n${invoiceText(invoice)}` : text, html: toHtml(text) + (invoice ? invoiceHtml(invoice) : '') };
    const answer = await this.post('Resend', 'https://api.resend.com/emails', this.env.RESEND_API_KEY, body, { 'Idempotency-Key': id });
    return z.object({ id: z.string() }).parse(answer).id;
  }

  private async whatsapp(phone: string, message: Message, name: string): Promise<string> {
    const parameters = Object.values(pick(message)).map((text) => ({ type: 'text', text }));
    const answer = await this.post(
      'WhatsApp',
      `https://graph.facebook.com/${this.env.WHATSAPP_API_VERSION}/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      this.env.WHATSAPP_ACCESS_TOKEN,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone.replace(/\D/g, ''),
        type: 'template',
        template: { name, language: { code: this.env.WHATSAPP_TEMPLATE_LANGUAGE }, components: parameters.length ? [{ type: 'body', parameters }] : [] },
      },
    );
    return z.object({ messages: z.tuple([z.object({ id: z.string() })]) }).parse(answer).messages[0].id;
  }

  private async post(provider: string, url: string, token: string | undefined, body: object, headers: Record<string, string> = {}): Promise<unknown> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return res.json();
    const reason = z.object({ message: z.string() }).or(z.object({ error: z.object({ message: z.string() }) }).transform((e) => e.error)).safeParse(await res.json().catch(() => null));
    const text = `${provider} answered ${res.status}: ${reason.data?.message ?? 'no reason given'}`;
    // Wrong keys and "too many requests" are worth another try once they are put right.
    throw [400, 404, 422].includes(res.status) ? new ProviderRefusal(text) : new Error(text);
  }
}

/** The variables that the wording uses, in its order. Providers refuse empty ones and line breaks. */
const pick = ({ template, variables }: Message): Variables =>
  Object.fromEntries(variablesIn(template).map((name) => [name, variables[name]?.replace(/\s+/g, ' ').trim() || '-']));

const toHtml = (text: string) =>
  text
    .split('\n\n')
    .map((paragraph) => `<p>${escape(paragraph).replace(/https?:\/\/[^\s&]+/g, '<a href="$&">$&</a>').replaceAll('\n', '<br>')}</p>`)
    .join('\n');
