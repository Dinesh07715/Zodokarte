import { escape } from './escape.js';

/** Fixed when the message is queued. Amounts are written out already. */
export interface Invoice {
  number: string;
  date: string;
  from: string[];
  to: string[];
  lines: { name: string; detail: string; amount: string }[];
  totals: { name: string; amount: string }[];
  note: string;
}

export const invoiceText = ({ number, date, from, to, lines, totals, note }: Invoice): string =>
  [
    `INVOICE ${number}\n${date}`,
    `From:\n${from.join('\n')}`,
    `To:\n${to.join('\n')}`,
    lines.map((l) => `${l.name}${l.detail && ` (${l.detail})`}: ${l.amount}`).join('\n'),
    totals.map((t) => `${t.name}: ${t.amount}`).join('\n'),
    note,
  ].join('\n\n');

/** Styles stand on each element, because mail programs drop style sheets. */
export function invoiceHtml({ number, date, from, to, lines, totals, note }: Invoice): string {
  const address = (title: string, text: string[]) => `<td style="padding:0 16px 16px 0;vertical-align:top"><strong>${title}</strong><br>${text.map(escape).join('<br>')}</td>`;
  const row = (name: string, amount: string, detail = '') =>
    `<tr><td style="padding:8px 0;border-top:1px solid #ddd">${escape(name)}${detail && `<br><span style="color:#666">${escape(detail)}</span>`}</td><td style="padding:8px 0;border-top:1px solid #ddd;text-align:right;white-space:nowrap">${escape(amount)}</td></tr>`;
  return `
<div style="max-width:560px;margin-top:24px;padding:20px;border:1px solid #ddd">
<h2 style="margin:0 0 4px">Invoice ${escape(number)}</h2><p style="margin:0 0 16px">${escape(date)}</p>
<table role="presentation" style="width:100%;border-collapse:collapse"><tr>${address('From', from)}${address('To', to)}</tr></table>
<table style="width:100%;border-collapse:collapse">${lines.map((l) => row(l.name, l.amount, l.detail)).join('')}${totals.map((t) => row(t.name, t.amount)).join('')}</table>
<p style="color:#666">${escape(note)}</p>
</div>`;
}
