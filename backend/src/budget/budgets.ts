// Budgets modèles : recopiés en enveloppes dans chaque nouveau mois.
import { Hono } from 'hono';
import { all, get, run } from '../database/connection.ts';
import type { Env } from '../http/session.ts';
import { amount, fail, idParam, readBody, text } from '../http/validation.ts';
import type { Budget } from '../../../shared/types.ts';

export const budgetsFor = (userId: number) =>
  all<Budget>('SELECT id, name, amount FROM budgets WHERE user_id = ? ORDER BY name COLLATE NOCASE', userId);

function readBudget(body: Record<string, unknown>) {
  const value = amount(body.amount, 'montant');
  if (value < 0) throw fail(400, 'Le montant ne peut pas être négatif');
  return { name: text(body.name, 'nom'), amount: value };
}

function ownBudget(budgetId: number, userId: number) {
  if (!get('SELECT 1 FROM budgets WHERE id = ? AND user_id = ?', budgetId, userId)) throw fail(404, 'Budget introuvable');
  return budgetId;
}

export const budgetRoutes = new Hono<Env>();

budgetRoutes.get('/', (c) => c.json(budgetsFor(c.var.user.id)));

budgetRoutes.post('/', async (c) => {
  const b = readBudget(await readBody(c));
  run('INSERT INTO budgets (user_id, name, amount) VALUES (?, ?, ?)', c.var.user.id, b.name, b.amount);
  return c.json(budgetsFor(c.var.user.id));
});

budgetRoutes.put('/:id', async (c) => {
  const id = ownBudget(idParam(c.req.param('id')), c.var.user.id);
  const b = readBudget(await readBody(c));
  run('UPDATE budgets SET name = ?, amount = ? WHERE id = ?', b.name, b.amount, id);
  return c.json(budgetsFor(c.var.user.id));
});

budgetRoutes.delete('/:id', (c) => {
  run('DELETE FROM budgets WHERE id = ?', ownBudget(idParam(c.req.param('id')), c.var.user.id));
  return c.json(budgetsFor(c.var.user.id));
});
