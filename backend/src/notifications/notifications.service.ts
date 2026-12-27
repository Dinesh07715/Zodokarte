import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { NotificationChannel, Prisma } from '../generated/prisma/client.js';
import { SettingsService, type AllSettings } from '../settings/settings.service.js';
import { MEAL_NAMES } from '../bookings/booking-rules.js';
import type { Invoice } from './invoice.js';
import { Channels, type Message } from './channels.js';
import { definitionOf, isActiveByDefault, needsApproval, render, type NotificationEvent, type Variables } from './events.js';

type Tx = Prisma.TransactionClient;
type About = { bookingId: string } | { orderId: string } | { callbackId: string };
/** The invoice comes with the food. */
const WITH_INVOICE: NotificationEvent[] = ['booking.delivered', 'order.delivered'];
const CHANNELS: NotificationChannel[] = ['EMAIL', 'WHATSAPP', 'SMS'];

const rupees = (amount: Prisma.Decimal) => `₹${new Intl.NumberFormat('en-IN', { minimumFractionDigits: amount.isInteger() ? 0 : 2 }).format(amount.toNumber())}`;
const REASONS = { CATERING: 'Catering', SNACKS: 'Snacks', EXISTING_ORDER: 'An existing order', OTHER: 'Something else' };

interface Subject {
  customer: { email: string | null; phone: string | null };
  userId?: string;
  variables: Variables;
  invoice?: () => Invoice;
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
    const { customer, userId, variables, invoice } = await this.describe(tx, about, settings, audience === 'STAFF');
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
      const payload: Message = { subject: render(own?.subject ?? standardSubject, variables), text: render(template, variables), template, providerTemplateId: own?.providerTemplateId ?? null, variables, ...(channel === 'EMAIL' && WITH_INVOICE.includes(event) && { invoice: invoice?.() }) };
      await tx.notification.create({ data: { event, channel, recipient, payload: { ...payload } as unknown as Prisma.InputJsonObject, templateId: own?.id, userId, ...('callbackId' in about ? {} : about) } });
    }
  }

  private async describe(tx: Tx, about: About, settings: AllSettings, isForStaff: boolean): Promise<Subject> {
    const timeZone = settings['business.timezone'];
    const time = (at: Date | null) => at?.toLocaleString('en-IN', { timeZone, dateStyle: 'medium', timeStyle: 'short' }) ?? '';
    const link = (customerPath: string, staffPath: string) => (this.env.WEBSITE_URL ?? this.env.CORS_ORIGINS[0] ?? '') + (isForStaff ? staffPath : customerPath);

    const invoice = (of: { number: string; contactName: string; contactPhone: string; address: string; lines: Invoice['lines']; extra?: Invoice['totals']; total: Prisma.Decimal; paid: Prisma.Decimal }): Invoice => ({
      number: of.number,
      date: new Date().toLocaleDateString('en-IN', { timeZone, dateStyle: 'long' }),
      from: [settings['business.name'], settings['business.address'], settings['business.phone'], settings['business.email']].filter((line) => line !== null),
      to: [of.contactName, of.address, of.contactPhone],
      lines: of.lines,
      totals: [...(of.extra ?? []), { name: 'Total', amount: rupees(of.total) }, { name: 'Paid', amount: rupees(of.paid) }, { name: 'Left to pay', amount: rupees(of.total.sub(of.paid)) }],
      note: 'Taxes are included in the prices.',
    });
    const place = (a: { addressLine: string; city: string; state: string | null; pincode: string }) => `${a.addressLine}, ${a.city}${a.state ? `, ${a.state}` : ''} ${a.pincode}`;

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
          paid: rupees(o.amountPaid),
          balance: rupees(o.totalAmount.sub(o.amountPaid)),
          deadline: time(o.holdExpiresAt),
          link: link(`/my-orders/${o.orderNumber}`, `/admin/orders/${o.orderNumber}`),
        },
        invoice: () =>
          invoice({
            ...o,
            number: o.orderNumber,
            address: place(o),
            lines: o.items.map((i) => ({ name: `${i.productName}, ${i.variantLabel}`, detail: `${i.quantity} × ${rupees(i.unitPrice)}`, amount: rupees(i.lineTotal) })),
            extra: [...(o.discountAmount.isZero() ? [] : [{ name: 'Discount', amount: `-${rupees(o.discountAmount)}` }]), { name: 'Delivery', amount: rupees(o.deliveryCharge) }],
            total: o.totalAmount,
            paid: o.amountPaid,
          }),
      };
    }
    const b = await tx.booking.findUniqueOrThrow({ where: { id: about.bookingId }, include: { customizations: true } });
    return {
      customer: { email: b.contactEmail, phone: b.contactPhone },
      userId: b.customerId,
      variables: {
        name: b.contactName,
        reference: b.bookingNumber,
        date: b.eventDate.toLocaleDateString('en-IN', { timeZone: 'UTC', dateStyle: 'full' }),
        meal: MEAL_NAMES[b.slot],
        menu: b.menuName,
        guests: String(b.guestCount),
        total: rupees(b.totalAmount),
        advance: rupees(b.advanceAmount.sub(b.amountPaid).clampedTo(0, b.totalAmount)),
        paid: rupees(b.amountPaid),
        balance: rupees(b.totalAmount.sub(b.amountPaid)),
        deadline: time(b.holdExpiresAt),
        link: link(`/my-bookings/${b.bookingNumber}`, `/admin/bookings/${b.bookingNumber}`),
      },
      invoice: () =>
        invoice({
          ...b,
          number: b.bookingNumber,
          address: place(b),
          lines: [
            { name: b.menuName, detail: `${b.guestCount} guests × ${rupees(b.basePricePerPerson)}`, amount: rupees(b.basePricePerPerson.mul(b.guestCount)) },
            ...b.customizations.map((c) => ({ name: c.replacedName ? `${c.name} instead of ${c.replacedName}` : c.name, detail: c.chargeType === 'PER_PERSON' ? `${b.guestCount} guests × ${rupees(c.unitPrice)}` : '', amount: rupees(c.totalPrice) })),
          ],
          total: b.totalAmount,
          paid: b.amountPaid,
        }),
    };
  }
}
