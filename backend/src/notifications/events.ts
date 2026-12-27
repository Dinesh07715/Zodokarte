import type { NotificationChannel } from '../generated/prisma/client.js';

const BOOKING = ['name', 'reference', 'date', 'meal', 'menu', 'guests', 'total', 'advance', 'paid', 'balance', 'deadline', 'note', 'link', 'business'] as const;
const ORDER = ['name', 'reference', 'items', 'total', 'paid', 'balance', 'deadline', 'note', 'link', 'business'] as const;
const PAYMENT = ['name', 'reference', 'amount', 'total', 'paid', 'balance', 'link', 'business'] as const;

export interface EventDefinition {
  /** For the owner's screens. */
  title: string;
  audience: 'CUSTOMER' | 'STAFF';
  variables: readonly string[];
  subject: string;
  body: string;
}

/**
 * Every message the site can send, with its standard wording. The owner may reword each one
 * (notification_templates). Lines whose variables are all empty are left out.
 */
export const EVENTS = {
  'booking.received': {
    title: 'Booking request received',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'We have your booking request {{reference}}',
    body: 'Hello {{name}},\n\nWe have your request {{reference}}: {{menu}} for {{guests}} guests, {{meal}} on {{date}}. The total is {{total}}.\n\nYour date is held. We will confirm it soon.\n\nFollow it here: {{link}}',
  },
  'booking.payment_due': {
    title: 'Payment for a booking asked for',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'Please pay for your booking {{reference}}',
    body: 'Hello {{name}},\n\nWe can cook for you on {{date}}. To confirm booking {{reference}}, please pay {{advance}}.\n\nPlease pay by {{deadline}}.\n\n{{note}}\n\nPay here: {{link}}',
  },
  'booking.confirmed': {
    title: 'Booking and menu confirmed',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'Your booking {{reference}} is confirmed',
    body: 'Hello {{name}},\n\nBooking {{reference}} is confirmed: {{menu}} for {{guests}} guests, {{meal}} on {{date}}.\n\nTotal {{total}}, paid {{paid}}, left to pay {{balance}}.\n\n{{note}}\n\nYour menu: {{link}}',
  },
  'booking.preparing': {
    title: 'Catering being prepared',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'We are cooking for your booking {{reference}}',
    body: 'Hello {{name}},\n\nWe have started on the food for booking {{reference}}, {{meal}} on {{date}}.\n\n{{note}}\n\nFollow it here: {{link}}',
  },
  'booking.dispatched': {
    title: 'Catering on its way',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'Your food is on its way',
    body: 'Hello {{name}},\n\nThe food for booking {{reference}} is on its way. Please keep your phone close.\n\n{{note}}',
  },
  'booking.delivered': {
    title: 'Catering delivered',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'Delivered: your booking {{reference}} and its invoice',
    body: 'Hello {{name}},\n\nThe food for booking {{reference}} has been delivered. Thank you for choosing {{business}}.\n\n{{note}}',
  },
  'booking.cancelled': {
    title: 'Booking cancelled',
    audience: 'CUSTOMER',
    variables: BOOKING,
    subject: 'Booking {{reference}} is cancelled',
    body: 'Hello {{name}},\n\nBooking {{reference}} for {{date}} is cancelled.\n\nReason: {{note}}\n\nDetails: {{link}}',
  },
  'order.received': {
    title: 'Snack order received',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'We have your order {{reference}}',
    body: 'Hello {{name}},\n\nWe have your order {{reference}}: {{items}}. The total is {{total}}.\n\nPlease pay by {{deadline}}, so that we can keep it for you.\n\nFollow it here: {{link}}',
  },
  'order.accepted': {
    title: 'Snack order accepted',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'Your order {{reference}} is accepted',
    body: 'Hello {{name}},\n\nWe have accepted order {{reference}} and will start on it soon.\n\n{{note}}\n\nFollow it here: {{link}}',
  },
  'order.preparing': {
    title: 'Snack order being prepared',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'We are preparing your order {{reference}}',
    body: 'Hello {{name}},\n\nWe are preparing order {{reference}} now.\n\n{{note}}\n\nFollow it here: {{link}}',
  },
  'order.ready': {
    title: 'Snack order packed',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'Your order {{reference}} is packed',
    body: 'Hello {{name}},\n\nOrder {{reference}} is packed and will leave our kitchen soon.\n\n{{note}}\n\nFollow it here: {{link}}',
  },
  'order.dispatched': {
    title: 'Snack order on its way',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'Your order {{reference}} is on its way',
    body: 'Hello {{name}},\n\nOrder {{reference}} is on its way. Please keep your phone close.\n\n{{note}}\n\nFollow it here: {{link}}',
  },
  'order.delivered': {
    title: 'Snack order delivered',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'Delivered: your order {{reference}} and its invoice',
    body: 'Hello {{name}},\n\nOrder {{reference}} has been delivered. Thank you for ordering from {{business}}.\n\n{{note}}',
  },
  'order.cancelled': {
    title: 'Snack order cancelled',
    audience: 'CUSTOMER',
    variables: ORDER,
    subject: 'Order {{reference}} is cancelled',
    body: 'Hello {{name}},\n\nOrder {{reference}} is cancelled.\n\nReason: {{note}}\n\nDetails: {{link}}',
  },
  'payment.received': {
    title: 'Payment received',
    audience: 'CUSTOMER',
    variables: PAYMENT,
    subject: 'We have received {{amount}} for {{reference}}',
    body: 'Hello {{name}},\n\nThank you. We have received {{amount}} for {{reference}}. Left to pay: {{balance}}.\n\nDetails: {{link}}',
  },
  'payment.refunded': {
    title: 'Refund made',
    audience: 'CUSTOMER',
    variables: PAYMENT,
    subject: 'Refund of {{amount}} for {{reference}}',
    body: 'Hello {{name}},\n\nWe have refunded {{amount}} for {{reference}}. It goes back the way you paid; banks can need some days to show it.\n\nDetails: {{link}}',
  },
  'staff.booking': {
    title: 'For you: new booking',
    audience: 'STAFF',
    variables: BOOKING,
    subject: 'New booking {{reference}} for {{date}}',
    body: '{{name}} asks for {{menu}}, {{guests}} guests, {{meal}} on {{date}}. Total {{total}}, paid {{paid}}.\n\nOpen it: {{link}}',
  },
  'staff.order': {
    title: 'For you: new snack order',
    audience: 'STAFF',
    variables: ORDER,
    subject: 'New snack order {{reference}}',
    body: '{{name}} ordered {{items}}. Total {{total}}, paid {{paid}}.\n\nOpen it: {{link}}',
  },
  'staff.callback': {
    title: 'For you: callback request',
    audience: 'STAFF',
    variables: ['name', 'phone', 'reason', 'time', 'note', 'link', 'business'],
    subject: 'Please call {{name}} at {{time}}',
    body: '{{name}} ({{phone}}) asks for a call at {{time}}, about: {{reason}}.\n\n{{note}}\n\nOpen it: {{link}}',
  },
} as const satisfies Record<string, EventDefinition>;

export type NotificationEvent = keyof typeof EVENTS;
export const eventNames = Object.keys(EVENTS) as NotificationEvent[];
export const definitionOf = (event: NotificationEvent): EventDefinition => EVENTS[event];

/** Text messages cost money each, so they are sent only where the owner turns them on. */
export const isActiveByDefault = (channel: NotificationChannel) => channel !== 'SMS';

/** WhatsApp and SMS providers send only wording they have approved; we name it and supply the variables. */
export const needsApproval = (channel: NotificationChannel) => channel !== 'EMAIL';

const VARIABLE = /\{\{(\w+)\}\}/g;
/** In the order they first appear, as WhatsApp numbers them. */
export const variablesIn = (text: string): string[] => [...new Set([...text.matchAll(VARIABLE)].map((m) => m[1]!))];

export type Variables = Record<string, string>;

export function render(text: string, variables: Variables): string {
  return text
    .split('\n')
    .filter((line) => {
      const used = variablesIn(line);
      return used.length === 0 || used.some((name) => variables[name]);
    })
    .map((line) => line.replace(VARIABLE, (_, name: string) => variables[name] ?? ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
