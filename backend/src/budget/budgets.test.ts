import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hono } from 'hono';
import type { Budget } from '../../../shared/types.ts';
import type { Env } from '../http/session.ts';
import { budgetRoutes } from './budgets.ts';
import { testApp } from './test-app.ts';

const call = testApp((app: Hono<Env>) => app.route('/budgets', budgetRoutes));

test('créer puis lister un budget', async () => {
  const created = await call<Budget[]>('POST', '/budgets', { name: 'Essence', amount: 200 });
  assert.equal(created.status, 200);
  assert.deepEqual(created.body.map((b) => [b.name, b.amount]), [['Essence', 200]]);
  assert.deepEqual((await call<Budget[]>('GET', '/budgets')).body, created.body);
});

test('un montant négatif est refusé, un montant de 0 est accepté', async () => {
  assert.equal((await call('POST', '/budgets', { name: 'Négatif', amount: -1 })).status, 400);
  assert.equal((await call('POST', '/budgets', { name: 'Zéro', amount: 0 })).status, 200);
});

test("le budget d'un autre utilisateur est introuvable", async () => {
  const [essence] = (await call<Budget[]>('GET', '/budgets')).body;
  assert.equal((await call('PUT', `/budgets/${essence.id}`, { name: 'Volé', amount: 1 }, 2)).status, 404);
  assert.equal((await call('DELETE', `/budgets/${essence.id}`, undefined, 2)).status, 404);
  assert.deepEqual((await call<Budget[]>('GET', '/budgets', undefined, 2)).body, []);
});

test('modifier puis supprimer', async () => {
  const [first] = (await call<Budget[]>('GET', '/budgets')).body;
  const updated = await call<Budget[]>('PUT', `/budgets/${first.id}`, { name: 'Essence', amount: 250 });
  assert.equal(updated.body.find((b) => b.id === first.id)?.amount, 250);
  const left = await call<Budget[]>('DELETE', `/budgets/${first.id}`);
  assert.equal(left.body.some((b) => b.id === first.id), false);
});
