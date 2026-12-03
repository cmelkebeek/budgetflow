import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetLeft, type Line, type Month, type MonthBudget, monthSpent, monthUnpaid } from './types.ts';

const line = (id: number, amount: number, extra: Partial<Line> = {}): Line => ({
  id,
  name: `ligne ${id}`,
  amount,
  paid: true,
  kind: 'recurring',
  share: 100,
  fuel: null,
  recurringId: null,
  wishId: null,
  monthBudgetId: null,
  ...extra,
});

const essence = (spent: number): MonthBudget => ({ id: 1, name: 'Essence', amount: 200, recurringId: 1, spent });

const month = (budget: MonthBudget, extraLines: Line[] = []): Month => ({
  month: '2026-12',
  income: 2000,
  incomes: [],
  budgets: [budget],
  lines: [
    line(1, 800),
    line(2, 100, { paid: false }),
    line(3, 30, { kind: 'extra' }),
    ...extraLines,
  ],
});

test("l'enveloppe compte en entier tant qu'elle n'est pas dépassée", () => {
  const m = month(essence(120));
  assert.equal(monthSpent(m), 800 + 100 + 30 + 200);
  assert.equal(monthUnpaid(m), 100 + 80);
  assert.equal(budgetLeft(m.budgets[0]), 80);
});

test("un dépassement compte pour le réel et ne réserve plus rien", () => {
  const m = month(essence(230));
  assert.equal(monthSpent(m), 800 + 100 + 30 + 230);
  assert.equal(monthUnpaid(m), 100);
  assert.equal(budgetLeft(m.budgets[0]), -30);
});

test('les dépenses rattachées ne sont pas comptées deux fois', () => {
  const m = month(essence(45), [line(4, 45, { kind: 'extra', monthBudgetId: 1 })]);
  assert.equal(monthSpent(m), 800 + 100 + 30 + 200);
  assert.equal(monthUnpaid(m), 100 + 155);
});
