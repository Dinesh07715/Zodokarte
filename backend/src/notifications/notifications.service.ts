import { Inject, Injectable } from '@nestjs/common';
import type { PolicySnapshot } from '../bookings/booking.mapper.js';
import { isPriceOpen, menuRequestOf, wishesText } from '../bookings/menu-request.js';
import { MEAL_WORDS, mealOf } from '../common/meals.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { Prisma, type NotificationChannel } from '../generated/prisma/client.js';
import { SettingsService, type AllSettings } from '../settings/settings.service.js';
import { Channels, type Message } from './channels.js';
import { definitionOf, isActiveByDefault, needsApproval, render, type NotificationEvent, type Variables } from './events.js';

type Tx = Prisma.TransactionClient;
type About = { bookingId: string } | { orderId: string } | { callbackId: string };
const CHANNELS: NotificationChannel[] = ['EMAIL', 'WHATSAPP', 'SMS'];

const inTotal = (charge: Prisma.Decimal) => `${rupees(charge)}, included in the total`;
const rupees = (amount: Prisma.Decimal) => `₹${new Intl.NumberFormat('en-IN', { minimumFractionDigits: amount.isInteger() ? 0 : 2 }).format(amount.toNumber())}`;
const REASONS = { CATERING: 'Catering', SNACKS: 'Snacks', EXISTING_ORDER: 'An existing order', OTHER: 'Something else' };

interface Subject {
  customer: { email: string | null; phone: string | null };
  userId?: string;
  variables: Variables;
}

/**
 * Puts messages in the outbox, in the same transaction as what they are about: a change that
 * fails sends nothing, and a change that is made cannot lose its message. NotificationSender
 * does the sending. Nothing is queued for a channel that is not connected.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly settings: SettingsService,
    private readonly channels: Channels,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async queue(tx: Tx, event: NotificationEvent, about: About, extra: { note?: string; amount?: Prisma.Decimal } = {}): Promise<void> {
    const open = CHANNELS.filter((channel) => this.channels.mode(channel) !== 'OFF');
    if (open.length === 0) return;
    const { audience, subject: standardSubject, body: standardBody } = definitionOf(event);
    const settings = await this.settings.getAll(tx);
    const { customer, userId, variables } = await this.describe(tx, about, settings, audience === 'STAFF');
    variables.note = extra.note ?? variables.note ?? '';
    variables.business = settings['business.name'];
    if (extra.amount) variables.amount = rupees(extra.amount);

    const staffWhatsapp = settings['notifications.staffWhatsapp'];
    const to = audience === 'STAFF' ? { email: settings['notifications.staffEmail'], phone: staffWhatsapp } : customer;
    const stored = new Map((await tx.notificationTemplate.findMany({ where: { event } })).map((t) => [t.channel, t]));
    for (const channel of open) {
      const own = stored.get(channel);
      const recipient = channel === 'EMAIL' ? to.email : to.phone;
      if (!recipient || !(own?.isActive ?? isActiveByDefault(channel))) continue;
      if (needsApproval(channel) && !own?.providerTemplateId && this.channels.mode(channel) === 'LIVE') continue;
      const template = own?.body ?? standardBody;
      const payload: Message = { subject: render(own?.subject ?? standardSubject, variables), text: render(template, variables), template, providerTemplateId: own?.providerTemplateId ?? null, variables };
      await tx.notification.create({ data: { event, channel, recipient, payload: { ...payload }, templateId: own?.id, userId, ...('callbackId' in about ? {} : about) } });
    }
  }

  private async describe(tx: Tx, about: About, settings: AllSettings, isForStaff: boolean): Promise<Subject> {
    const timeZone = settings['business.timezone'];
    const time = (at: Date | null) => at?.toLocaleString('en-IN', { timeZone, dateStyle: 'medium', timeStyle: 'short' }) ?? '';
    const link = (customerPath: string, staffPath: string) => (this.env.WEBSITE_URL ?? this.env.CORS_ORIGINS[0] ?? '') + (isForStaff ? staffPath : customerPath);

    if ('callbackId' in about) {
      const c = await tx.callbackRequest.findUniqueOrThrow({ where: { id: about.callbackId } });
      return {
        customer: { email: null, phone: c.phone },
        variables: { name: c.name, phone: c.phone, reason: REASONS[c.reason], time: time(c.preferredAt), note: c.message ?? '', link: link('/contact', `/admin/callbacks/${c.id}`) },
      };
    }
    if ('orderId' in about) {
      const o = await tx.snackOrder.findUniqueOrThrow({ where: { id: about.orderId }, include: { items: true } });
      return {
        customer: { email: o.contactEmail, phone: o.contactPhone },
        userId: o.customerId,
        variables: {
          name: o.contactName,
          reference: o.orderNumber,
          items: o.items.map((i) => `${i.quantity} × ${i.productName}, ${i.variantLabel}`).join('; '),
          total: rupees(o.totalAmount),
          delivery: inTotal(o.deliveryCharge),
          paid: rupees(o.amountPaid),
          balance: rupees(o.totalAmount.sub(o.amountPaid)),
          deadline: time(o.holdExpiresAt),
          link: link(`/my-orders/${o.orderNumber}`, `/admin/orders/${o.orderNumber}`),
        },
      };
    }
    const b = await tx.booking.findUniqueOrThrow({ where: { id: about.bookingId } });
    const request = menuRequestOf(b);
    // Absent on bookings made while delivery was part of the menu price.
    const agreed = (b.policySnapshot as PolicySnapshot).delivery;
    return {
      customer: { email: b.contactEmail, phone: b.contactPhone },
      userId: b.customerId,
      variables: {
        name: b.contactName,
        reference: b.bookingNumber,
        date: b.eventDate.toLocaleDateString('en-IN', { timeZone: 'UTC', dateStyle: 'full' }),
        meal: MEAL_WORDS[mealOf(b)],
        menu: b.menuName,
        guests: String(b.guestCount),
        total: isPriceOpen(b) ? 'not set yet, because we price your own menu first' : rupees(b.totalAmount),
        delivery: !agreed ? '' : agreed.charge === null ? 'not known yet, so not in the total' : inTotal(new Prisma.Decimal(agreed.charge)),
        advance: rupees(b.advanceAmount.sub(b.amountPaid).clampedTo(0, b.totalAmount)),
        paid: rupees(b.amountPaid),
        balance: rupees(b.totalAmount.sub(b.amountPaid)),
        deadline: time(b.holdExpiresAt),
        // Only while they wait. Afterwards the booking itself says what was agreed.
        changes: request?.state === 'PENDING' ? [...(request.isOwn ? [request.package.map((dish) => dish.dishName).join(', ')] : []), ...[wishesText(request.asked)].filter(Boolean)].join('; ') : '',
        link: link(`/my-bookings/${b.bookingNumber}`, `/admin/bookings/${b.bookingNumber}`),
      },
    };
  }
}
