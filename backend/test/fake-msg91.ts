export const WIDGET = { OTP_PROVIDER: 'msg91_widget', SMS_PROVIDER: 'none', MSG91_WIDGET_ID: 'widget-1', MSG91_WIDGET_TOKEN: 'secret-widget-token', MSG91_AUTH_KEY: 'secret-auth-key' };

const no = (code: number | string, message: string) => Response.json({ type: 'error', code, message });
const yes = (message: string) => Response.json({ type: 'success', message });

interface FakeMsg91 {
  /** Codes that went out by SMS, by number with country code. */
  sms: Map<string, string>;
  calls: { path: string; body: Record<string, string> }[];
  /** How the widget is set up. */
  widget: Record<string, unknown>;
  /** Answers instead of MSG91 where it returns something. */
  instead: (path: string) => Response | undefined;
  reset: () => void;
  fetch: typeof fetch;
}

/** MSG91's widget API, answering in the shapes of https://docs.msg91.com/otp-widget. `other` gets all other calls. */
export function createFakeMsg91(other: typeof fetch): FakeMsg91 {
  const fake: FakeMsg91 = {
    sms: new Map(),
    calls: [],
    widget: {},
    instead: () => undefined,
    reset() {
      fake.sms.clear();
      fake.calls = [];
      fake.instead = () => undefined;
      fake.widget = { status: { value: '1', name: 'ENABLED' }, processType: { value: '2', name: 'MOBILE' }, verificationType: '1', otpLength: 6, captchaValidations: 0, invisible: 0, expiryTime: 5 };
    },
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== 'https://control.msg91.com') return other(input, init);
      const path = url.pathname.replace('/api/v5/widget/', '');
      const body = init?.body ? (JSON.parse(init.body as string) as Record<string, string>) : Object.fromEntries(url.searchParams);
      fake.calls.push({ path, body });
      const instead = fake.instead(path);
      if (instead) return instead;
      if (path === 'verifyAccessToken') {
        if (new Headers(init?.headers).get('authkey') !== WIDGET.MSG91_AUTH_KEY) return no('201', 'AuthenticationFailure');
        const token = tokens.get(body['access-token']!);
        if (!token) return no(701, 'invalid access-token');
        if (token.isUsed) return no(702, 'access-token already verified');
        token.isUsed = true;
        return yes(token.phone);
      }
      if (body.widgetId !== WIDGET.MSG91_WIDGET_ID || body.tokenAuth !== WIDGET.MSG91_WIDGET_TOKEN) return no('401', 'AuthenticationFailure');
      if (path === 'getWidgetProcess') return Response.json({ status: 'success', hasError: false, data: fake.widget });
      if (path === 'sendOtp') {
        const id = `35686b674f75${++count}`;
        requests.set(id, { phone: body.identifier!, code: String(100_000 + count), isVerified: false });
        fake.sms.set(body.identifier!, String(100_000 + count));
        return yes(id);
      }
      if (path === 'verifyOtp') {
        const request = requests.get(body.reqId!);
        if (request?.isVerified) return no(703, 'otp already verified');
        if (!request || request.code !== body.otp) return no(705, 'invalid otp');
        request.isVerified = true;
        const token = `eyJ0eXAi.${++count}.signature`;
        tokens.set(token, { phone: request.phone, isUsed: false });
        return yes(token);
      }
      throw new Error(`unexpected call to ${path}`);
    },
  };
  let count = 0;
  const requests = new Map<string, { phone: string; code: string; isVerified: boolean }>();
  const tokens = new Map<string, { phone: string; isUsed: boolean }>();
  fake.reset();
  return fake;
}
