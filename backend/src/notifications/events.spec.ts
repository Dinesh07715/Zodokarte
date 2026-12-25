import { describe, expect, it } from 'vitest';
import { definitionOf, eventNames, render, variablesIn } from './events.js';

describe('templates', () => {
  it('use only variables that their event provides', () => {
    for (const event of eventNames) {
      const { subject, body, variables } = definitionOf(event);
      expect(variables, event).toEqual(expect.arrayContaining(variablesIn(subject + body)));
    }
  });

  it('fill variables in and leave out lines without any value', () => {
    const text = 'Hello {{name}},\n\nPay by {{deadline}}.\n\nReason: {{note}}\n\nThe end';
    expect(render(text, { name: 'Asha', deadline: 'Friday', note: '' })).toBe('Hello Asha,\n\nPay by Friday.\n\nThe end');
    expect(render(text, { name: 'Asha' })).toBe('Hello Asha,\n\nThe end');
  });

  it('does not treat what customers typed as a template', () => {
    expect(render('Hello {{name}}', { name: '{{total}}', total: '₹5' })).toBe('Hello {{total}}');
  });

  it('numbers variables by first appearance', () => {
    expect(variablesIn('{{b}} {{a}} {{b}}')).toEqual(['b', 'a']);
  });
});
