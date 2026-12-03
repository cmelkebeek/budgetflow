import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Hono } from 'hono';
import type { Budget, Month, MonthSummary } from '../../../shared/types.ts';
import { get, run } from '../database/connection.ts';
import type { Env } from '../http/session.ts';
import { budgetRoutes } from './budgets.ts';
import { incomeRoutes, lineRoutes, monthBudgetRoutes, monthRoutes } from './months.ts';
import { testApp } from './test-app.ts';

const call = testApp((app: Hono<Env>) => {
  app.route('/budgets', budgetRoutes);
  app.route('/months', monthRoutes);
  app.route('/lines', lineRoutes);
  app.route('/incomes', incomeRoutes);
  app.route('/month-budgets', monthBudgetRoutes);
});

const createMonth = (month: string, user = 1) => call<Month>('POST', `/months/${month}`, { income: 2000 }, user);
const addExpense = (month: string, amount: number, monthBudgetId?: number) =>
  call<Month>('POST', `/months/${month}/lines`, { name: 'Plein', amount, monthBudgetId });
const summary = async (month: string) => (await call<MonthSummary[]>('GET', '/months')).body.find((m) => m.month === month)!;

// Un budget Essence de 200 € existe avant la création des mois de ces tests.
const essence = (await call<Budget[]>('POST', '/budgets', { name: 'Essence', amount: 200 })).body[0];

test('un nouveau mois reçoit une enveloppe par budget modèle', async () => {
  const { body } = await createMonth('2026-01');
  assert.deepEqual(body.budgets.map((b) => [b.name, b.amount, b.spent, b.budgetId]), [['Essence', 200, 0, essence.id]]);
});

test("une dépense rattachée remplit l'enveloppe sans être recomptée", async () => {
  const month = (await createMonth('2026-02')).body;
  const { body } = await addExpense('2026-02', 45, month.budgets[0].id);
  assert.equal(body.budgets[0].spent, 45);
  assert.equal(body.lines[0].monthBudgetId, body.budgets[0].id);
  assert.equal((await summary('2026-02')).spent, 200);
});

test("un dépassement compte pour le réel dans le total du mois", async () => {
  const month = (await createMonth('2026-03')).body;
  const { body } = await addExpense('2026-03', 230, month.budgets[0].id);
  assert.equal(body.budgets[0].spent, 230);
  const s = await summary('2026-03');
  assert.equal(s.spent, 230);
  assert.equal(s.unpaid, 0);
});

test("le total d'un mois réserve la part d'enveloppe non dépensée", async () => {
  const month = (await createMonth('2026-04')).body;
  await addExpense('2026-04', 120, month.budgets[0].id);
  assert.equal((await summary('2026-04')).unpaid, 80);
});

test("rattacher à l'enveloppe d'un autre mois ou d'un autre utilisateur est refusé", async () => {
  const mine = (await createMonth('2026-05')).body;
  const other = (await createMonth('2026-06')).body;
  assert.equal((await addExpense('2026-05', 10, other.budgets[0].id)).status, 404);
  await createMonth('2026-05', 2);
  const res = await call('POST', '/months/2026-05/lines', { name: 'Vol', amount: 10, monthBudgetId: mine.budgets[0].id }, 2);
  assert.equal(res.status, 404);
});

test("seules les dépenses ponctuelles peuvent être rattachées", async () => {
  const month = (await createMonth('2026-07')).body;
  const monthId = get<{ id: number }>("SELECT id FROM months WHERE month = '2026-07' AND user_id = 1")!.id;
  const lineId = Number(run("INSERT INTO lines (month_id, name, amount, kind) VALUES (?, 'Loyer', 500, 'recurring')", monthId).lastInsertRowid);
  assert.equal((await call('PATCH', `/lines/${lineId}`, { monthBudgetId: month.budgets[0].id })).status, 400);
});

test("changer ou retirer le budget d'une dépense", async () => {
  const month = (await createMonth('2026-08')).body;
  const withLine = (await addExpense('2026-08', 40, month.budgets[0].id)).body;
  const lineId = withLine.lines[0].id;
  const detached = await call<Month>('PATCH', `/lines/${lineId}`, { monthBudgetId: null });
  assert.equal(detached.body.lines[0].monthBudgetId, null);
  assert.equal(detached.body.budgets[0].spent, 0);
  const attached = await call<Month>('PATCH', `/lines/${lineId}`, { monthBudgetId: month.budgets[0].id });
  assert.equal(attached.body.budgets[0].spent, 40);
});

test("la synchro ne crée pas de doublon et met à jour le montant", async () => {
  await createMonth('2026-09');
  const first = await call<Month>('POST', '/months/2026-09/sync');
  assert.equal(first.body.budgets.length, 1);
  await call('PUT', `/budgets/${essence.id}`, { name: 'Essence', amount: 250 });
  const second = await call<Month>('POST', '/months/2026-09/sync');
  assert.deepEqual(second.body.budgets.map((b) => b.amount), [250]);
  await call('PUT', `/budgets/${essence.id}`, { name: 'Essence', amount: 200 });
});

test("la synchro ajoute l'enveloppe d'un budget créé après le mois", async () => {
  await createMonth('2026-10');
  const courses = (await call<Budget[]>('POST', '/budgets', { name: 'Courses', amount: 300 })).body.find((b) => b.name === 'Courses')!;
  const synced = await call<Month>('POST', '/months/2026-10/sync');
  assert.deepEqual(synced.body.budgets.map((b) => b.name).sort(), ['Courses', 'Essence']);
  await call('DELETE', `/budgets/${courses.id}`);
});

test("supprimer l'enveloppe ou le modèle garde les dépenses, détachées", async () => {
  const temp = (await call<Budget[]>('POST', '/budgets', { name: 'Temporaire', amount: 50 })).body.find((b) => b.name === 'Temporaire')!;
  const month = (await createMonth('2026-11')).body;
  const env = month.budgets.find((b) => b.name === 'Temporaire')!;
  await addExpense('2026-11', 20, env.id);
  await call('DELETE', `/budgets/${temp.id}`);
  const afterTemplate = (await call<{ month: Month }>('GET', '/months/2026-11')).body.month;
  assert.equal(afterTemplate.budgets.find((b) => b.name === 'Temporaire')?.budgetId, null);
  const afterEnvelope = await call<Month>('DELETE', `/month-budgets/${env.id}`);
  assert.equal(afterEnvelope.body.budgets.some((b) => b.name === 'Temporaire'), false);
  assert.equal(afterEnvelope.body.lines[0].monthBudgetId, null);
  assert.equal(afterEnvelope.body.lines[0].amount, 20);
});

test("une enveloppe à 0 € est acceptée, un montant négatif refusé", async () => {
  const month = (await createMonth('2027-01')).body;
  const id = month.budgets[0].id;
  assert.equal((await call<Month>('PATCH', `/month-budgets/${id}`, { amount: 0 })).body.budgets[0].amount, 0);
  assert.equal((await call('PATCH', `/month-budgets/${id}`, { amount: -5 })).status, 400);
  assert.equal((await call('PATCH', `/month-budgets/${id}`, { amount: 10 }, 2)).status, 404);
});
