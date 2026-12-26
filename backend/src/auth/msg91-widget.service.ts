import { HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException, type OnApplicationBootstrap } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { CodeNotSent } from './code-not-sent.js';

const TIMEOUT_MS = 8_000;
/** How long MSG91's answer about our settings is believed. */
const RECHECK_MS = { ready: 3_600_000, notReady: 60_000 };

/** MSG91's codes. It sends them as numbers or as text, and nearly always with HTTP status 200. */
const CODE = { invalidToken: 701, tokenUsed: 702, alreadyVerified: 703, tooManyTries: 704, wrongOtp: 705 };
/** A wrong token, key or widget, or an address that the key's IP security does not know. */
const NOT_LET_IN = [201, 401, 404, 418];

const loose = z.union([z.string(), z.number()]).transform(String).optional().catch(undefined);
const answer = z.object({ type: loose, status: loose, message: loose, error: loose, code: z.coerce.number().optional().catch(undefined), data: z.unknown().optional() });
const named = z.object({ value: loose }).optional().catch(undefined);
const settings = z.object({ status: named, processType: named, verificationType: loose, otpLength: z.coerce.number(), captchaValidations: loose, invisible: loose });
const isOn = (value: string | undefined) => value !== undefined && value !== '0' && value !== 'false';

/** MSG91 said no, as opposed to not answering. */
class Msg91Refusal extends Error {
  constructor(
    readonly code: number | null,
    readonly reason: string,
  ) {
    // Never somebody's number in the log.
    super(`MSG91 refused, code ${code ?? 'none'}: ${reason.replace(/\d{6,}/g, '…')}`);
  }
}

export type CodeCheck = 'right' | 'wrong' | 'expired' | 'too many tries';

/**
 * Sign-in codes with an MSG91 OTP Widget, through its server API: MSG91 makes the code, sends it by SMS and checks it.
 * The browser never talks to MSG91, so it sees neither the widget's token nor MSG91's verdict, and our limits on
 * sending apply. https://docs.msg91.com/otp-widget
 */
@Injectable()
export class Msg91WidgetService implements OnApplicationBootstrap {
  private readonly logger = new Logger(Msg91WidgetService.name);
  private checked?: { isReady: boolean; until: number };
  private checking?: Promise<boolean>;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get isChosen(): boolean {
    return this.env.OTP_PROVIDER === 'msg91_widget';
  }

  onApplicationBootstrap(): void {
    void this.isReady(); // So that the first visitor does not wait for it.
  }

  /** Whether MSG91 accepts our token and key, and the widget is set up for how we use it. Sends nothing. */
  async isReady(): Promise<boolean> {
    if (!this.isChosen) return false;
    if (this.checked && Date.now() < this.checked.until) return this.checked.isReady;
    this.checking ??= this.checkSettings().finally(() => (this.checking = undefined));
    return this.checked?.isReady ? true : this.checking;
  }

  private async checkSettings(): Promise<boolean> {
    let isReady: boolean;
    let isKnown = true;
    try {
      const problems = await this.findProblems();
      for (const problem of problems) this.logger.error(`Sign-in codes with the MSG91 widget are off: ${problem}`);
      isReady = problems.length === 0;
    } catch {
      // MSG91 being out of reach for a moment says nothing about settings it accepted before.
      this.logger.warn('MSG91 could not be reached to check the widget');
      isReady = this.checked?.isReady ?? false;
      isKnown = false;
    }
    this.checked = { isReady, until: Date.now() + (isReady && isKnown ? RECHECK_MS.ready : RECHECK_MS.notReady) };
    return isReady;
  }

  private async findProblems(): Promise<string[]> {
    const [widget, key] = await Promise.all([this.widgetProblems(), this.keyProblem()]);
    return key ? [...widget, key] : widget;
  }

  private async widgetProblems(): Promise<string[]> {
    const query = new URLSearchParams({ widgetId: this.env.MSG91_WIDGET_ID!, tokenAuth: this.env.MSG91_WIDGET_TOKEN! });
    let data: unknown;
    try {
      ({ data } = await this.call(`getWidgetProcess?${query.toString()}`));
    } catch (error) {
      if (error instanceof Msg91Refusal) return [`MSG91_WIDGET_ID or MSG91_WIDGET_TOKEN is not accepted. ${error.message}`];
      throw error;
    }
    const widget = settings.safeParse(data).data;
    if (!widget) return ['MSG91 described the widget in an unexpected way'];
    return [
      widget.status?.value === '0' && 'the widget is disabled',
      widget.processType?.value === '3' && 'the widget is for email only; it must send to mobile numbers',
      widget.verificationType === '2' && 'the widget sends a link; it must send an OTP',
      widget.otpLength !== 6 && `the widget's OTP length is ${widget.otpLength}; it must be 6`,
      isOn(widget.captchaValidations) && 'captcha validation is on; MSG91 does not support it here, so turn it off',
      isOn(widget.invisible) && 'invisible OTP is on; MSG91 does not support it here, so turn it off',
    ].filter((problem) => problem !== false);
  }

  /** Any text in place of an access token is refused as such, but only after the key was accepted. */
  private async keyProblem(): Promise<string | null> {
    try {
      await this.readToken('check');
    } catch (error) {
      if (!(error instanceof Msg91Refusal)) throw error;
      if (error.code !== null && NOT_LET_IN.includes(error.code)) return `MSG91_AUTH_KEY is not accepted, or its IP security does not know this server. ${error.message}`;
    }
    return null;
  }

  /** Has MSG91 send a code. Returns its name for this request, which is needed to check the code. */
  async send(phone: string): Promise<string> {
    let reason = 'MSG91 did not answer';
    try {
      const { message } = await this.call('sendOtp', { ...this.widget, identifier: phone.replace(/\D/g, '') });
      if (message && /^[\w-]{1,200}$/.test(message)) return message;
      reason = 'unexpected answer from MSG91';
    } catch (error) {
      if (error instanceof Msg91Refusal) {
        this.logger.error(`Sign-in code not sent: ${error.message}`);
        if (/invalid email\/mobile/i.test(error.reason)) throw new CodeNotSent(HttpStatus.BAD_REQUEST, 'PHONE_REFUSED', 'We could not send a code to this number. Please check it.', true);
        this.checked = undefined; // Probably our own settings or balance. Look again before the next one.
        throw new CodeNotSent(HttpStatus.SERVICE_UNAVAILABLE, 'SMS_FAILED', 'We could not send the code. Please check the number and try again in a minute.', false);
      }
    }
    this.logger.error(`A sign-in code may not have been sent: ${reason}`);
    throw new CodeNotSent(HttpStatus.SERVICE_UNAVAILABLE, 'SMS_FAILED', 'We could not send the code. Please try again in a minute.', true);
  }

  /**
   * Has MSG91 check the code, then asks with our secret key which number the proof it hands out is for.
   * Only "right" for exactly `phone` counts, and MSG91 accepts each proof once.
   */
  async check(request: string, phone: string, code: string): Promise<CodeCheck> {
    try {
      const { message: token } = await this.call('verifyOtp', { ...this.widget, reqId: request, otp: code });
      if (!token) throw new Error('no access token');
      const { message: proven } = await this.readToken(token);
      if (proven === phone.replace(/\D/g, '')) return 'right';
      this.logger.error('MSG91 confirmed a code for another number than the one signing in. Refused.');
      return 'wrong';
    } catch (error) {
      if (error instanceof Msg91Refusal) {
        if (/expire/i.test(error.reason)) return 'expired';
        if (error.code === CODE.tooManyTries) return 'too many tries';
        if (error.code !== null && [CODE.wrongOtp, CODE.alreadyVerified, CODE.invalidToken, CODE.tokenUsed].includes(error.code)) return 'wrong';
        this.checked = undefined;
      }
      this.logger.error(`A sign-in code could not be checked: ${error instanceof Msg91Refusal ? error.message : 'no usable answer from MSG91'}`);
      throw new ServiceUnavailableException({ code: 'CODE_NOT_CHECKED', message: 'We could not check the code just now. Please try again, or ask for a new one.' });
    }
  }

  private get widget() {
    return { widgetId: this.env.MSG91_WIDGET_ID, tokenAuth: this.env.MSG91_WIDGET_TOKEN };
  }

  private readToken(token: string) {
    return this.call('verifyAccessToken', { 'access-token': token }, { authkey: this.env.MSG91_AUTH_KEY! });
  }

  /** Errors never carry the request, which holds the token, the number or the code. */
  private async call(path: string, body?: object, headers: Record<string, string> = {}): Promise<z.output<typeof answer>> {
    const res = await fetch(`https://control.msg91.com/api/v5/widget/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const said = answer.safeParse(await res.json().catch(() => null)).data;
    if (res.status === 429 || res.status >= 500 || !said) throw new Error(`MSG91 answered ${res.status}`);
    if (res.ok && (said.type ?? said.status) === 'success') return said;
    throw new Msg91Refusal(said.code ?? null, said.message ?? said.error ?? `status ${res.status}`);
  }
}
