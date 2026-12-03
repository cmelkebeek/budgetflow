// Mois et leurs lignes de dépenses. Le montant d'une ligne est figé à la création, pour garder l'historique.
import { Hono } from 'hono';
import { all, get, run, transaction } from '../database/connection.ts';
import type { Env } from '../http/session.ts';
import { amount, fail, fuel, idParam, monthParam, readBody, text } from '../http/validation.ts';
import {
  fuelCost,
  type Income,
  type Line,
  type LineKind,
  type Month,
  type MonthBudget,
  type MonthResponse,
  type MonthSummary,
  monthSpent,
  monthUnpaid,
  type Recurring,
  round2,
  totalIncome,
} from '../../../shared/types.ts';
import { parseFuel, recurringFor } from './recurring.ts';

interface LineRow {
  id: number;
  month_id: number;
  name: string;
  amount: number;
  paid: number;
  kind: LineKind;
  share: number;
  fuel: string | null;
  recurring_id: number | null;
  wish_id: number | null;
  month_budget_id: number | null;
}

interface MonthBudgetRow {
  id: number;
  month_id: number;
  name: string;
  amount: number;
  recurring_id: number | null;
  spent: number;
}

const toLine = (r: LineRow): Line => ({
  id: r.id,
  name: r.name,
  amount: r.amount,
  paid: r.paid === 1,
  kind: r.kind,
  share: r.share,
  fuel: parseFuel(r.fuel),
  recurringId: r.recurring_id,
  wishId: r.wish_id,
  monthBudgetId: r.month_budget_id,
});

const toMonthBudget = (r: MonthBudgetRow): MonthBudget => ({
  id: r.id,
  name: r.name,
  amount: r.amount,
  recurringId: r.recurring_id,
  spent: round2(r.spent),
});

const MONTH_BUDGETS = `SELECT b.id, b.month_id, b.name, b.amount, b.recurring_id,
       COALESCE((SELECT SUM(l.amount) FROM lines l WHERE l.month_budget_id = b.id), 0) AS spent
  FROM month_budgets b`;

const monthId = (userId: number, month: string) =>
  get<{ id: number }>('SELECT id FROM months WHERE user_id = ? AND month = ?', userId, month)?.id;

function requireMonth(userId: number, month: string): number {
  const id = monthId(userId, month);
  if (id === undefined) throw fail(404, "Ce mois n'existe pas encore");
  return id;
}

function loadMonth(id: number): Month {
  const m = get<{ month: string; income: number }>('SELECT month, income FROM months WHERE id = ?', id)!;
  const incomes = all<Income>('SELECT id, name, amount FROM incomes WHERE month_id = ? ORDER BY id', id);
  const lines = all<LineRow>('SELECT * FROM lines WHERE month_id = ? ORDER BY id', id).map(toLine);
  const budgets = all<MonthBudgetRow>(`${MONTH_BUDGETS} WHERE b.month_id = ? ORDER BY b.name COLLATE NOCASE`, id).map(toMonthBudget);
  return { month: m.month, income: m.income, incomes, budgets, lines };
}

// Un mois pas encore créé est proposé avec le revenu du dernier mois saisi.
function monthResponse(userId: number, id: number | null): MonthResponse {
  const last = get<{ income: number }>('SELECT income FROM months WHERE user_id = ? ORDER BY month DESC LIMIT 1', userId);
  return { month: id === null ? null : loadMonth(id), suggestedIncome: last?.income ?? 0 };
}

function insertRecurringLine(monthId: number, r: Recurring) {
  run(
    `INSERT INTO lines (month_id, name, amount, kind, share, fuel, recurring_id) VALUES (?, ?, ?, 'recurring', ?, ?, ?)`,
    monthId,
    r.name,
    round2((r.amount * r.share) / 100),
    r.share,
    r.fuel && JSON.stringify(r.fuel),
    r.id,
  );
}

// Une charge marquée « budget » devient une enveloppe (ma part du montant) au lieu d'une ligne à payer.
function insertMonthBudget(monthId: number, r: Recurring) {
  run('INSERT INTO month_budgets (month_id, name, amount, recurring_id) VALUES (?, ?, ?, ?)', monthId, r.name, round2((r.amount * r.share) / 100), r.id);
}

function ownMonthBudget(id: number, userId: number): MonthBudgetRow {
  const row = get<MonthBudgetRow>(`${MONTH_BUDGETS} JOIN months m ON m.id = b.month_id WHERE b.id = ? AND m.user_id = ?`, id, userId);
  if (!row) throw fail(404, 'Budget introuvable');
  return row;
}

// Une dépense ne peut être rattachée qu'à une enveloppe du même mois.
function budgetOfMonth(monthId: number, value: unknown): number {
  const id = amount(value, 'budget');
  if (!get('SELECT 1 FROM month_budgets WHERE id = ? AND month_id = ?', id, monthId)) throw fail(404, 'Budget introuvable');
  return id;
}

function ownLine(lineId: number, userId: number): LineRow {
  const line = get<LineRow>('SELECT l.* FROM lines l JOIN months m ON m.id = l.month_id WHERE l.id = ? AND m.user_id = ?', lineId, userId);
  if (!line) throw fail(404, 'Ligne introuvable');
  return line;
}

// ---------- Mois ----------

export const monthRoutes = new Hono<Env>();

monthRoutes.get('/', (c) =>
  c.json(
    all<{ id: number }>('SELECT id FROM months WHERE user_id = ? ORDER BY month DESC', c.var.user.id).map((row): MonthSummary => {
      const m = loadMonth(row.id);
      return { month: m.month, income: totalIncome(m), spent: monthSpent(m), unpaid: monthUnpaid(m) };
    }),
  ),
);

monthRoutes.get('/:month', (c) => {
  const month = monthParam(c.req.param('month'));
  return c.json(monthResponse(c.var.user.id, monthId(c.var.user.id, month) ?? null));
});

monthRoutes.post('/:month', async (c) => {
  const month = monthParam(c.req.param('month'));
  const userId = c.var.user.id;
  const income = amount((await readBody(c)).income, 'revenu');
  if (monthId(userId, month) !== undefined) throw fail(409, 'Ce mois existe déjà');
  const id = transaction(() => {
    const id = Number(run('INSERT INTO months (user_id, month, income) VALUES (?, ?, ?)', userId, month, income).lastInsertRowid);
    for (const r of recurringFor(userId)) {
      if (r.budget) insertMonthBudget(id, r);
      else insertRecurringLine(id, r);
    }
    return id;
  });
  return c.json(loadMonth(id));
});

// Supprime un mois avec ses lignes et ses entrées. Les souhaits qui y étaient prévus redeviennent à prévoir.
monthRoutes.delete('/:month', (c) => {
  const userId = c.var.user.id;
  run('DELETE FROM months WHERE id = ?', requireMonth(userId, monthParam(c.req.param('month'))));
  return c.json(monthResponse(userId, null));
});

monthRoutes.patch('/:month', async (c) => {
  const id = requireMonth(c.var.user.id, monthParam(c.req.param('month')));
  run('UPDATE months SET income = ? WHERE id = ?', amount((await readBody(c)).income, 'revenu'), id);
  return c.json(loadMonth(id));
});

// Met à jour les lignes non payées d'après les charges récurrentes actuelles, et ajoute celles qui manquent.
// Les enveloppes de budget suivent les charges marquées « budget » : nom et montant mis à jour, manquantes ajoutées.
monthRoutes.post('/:month/sync', (c) => {
  const userId = c.var.user.id;
  const id = requireMonth(userId, monthParam(c.req.param('month')));
  transaction(() => {
    for (const r of recurringFor(userId)) {
      if (r.budget) continue; // les budgets sont gérés plus bas, en enveloppes
      const line = get<LineRow>('SELECT * FROM lines WHERE month_id = ? AND recurring_id = ?', id, r.id);
      if (!line) {
        insertRecurringLine(id, r);
      } else if (!line.paid) {
        // On garde les km saisis pour ce mois, seuls les autres paramètres viennent de la charge.
        const lineFuel = parseFuel(line.fuel);
        const f = r.fuel && { ...r.fuel, km: lineFuel?.km ?? r.fuel.km };
        const total = f ? fuelCost(f) : r.amount;
        run(
          'UPDATE lines SET name = ?, amount = ?, share = ?, fuel = ? WHERE id = ?',
          r.name,
          round2((total * r.share) / 100),
          r.share,
          f && JSON.stringify(f),
          line.id,
        );
      }
    }
    for (const r of recurringFor(userId).filter((r) => r.budget)) {
      if (get('SELECT 1 FROM month_budgets WHERE month_id = ? AND recurring_id = ?', id, r.id)) {
        run('UPDATE month_budgets SET name = ?, amount = ? WHERE month_id = ? AND recurring_id = ?', r.name, round2((r.amount * r.share) / 100), id, r.id);
      } else {
        insertMonthBudget(id, r);
      }
    }
  });
  return c.json(loadMonth(id));
});

// Ajoute une dépense ponctuelle (déjà payée : on la saisit une fois faite), ou un souhait de la liste (wishId).
monthRoutes.post('/:month/lines', async (c) => {
  const userId = c.var.user.id;
  const id = requireMonth(userId, monthParam(c.req.param('month')));
  const body = await readBody(c);
  if (body.wishId !== undefined) {
    const wish = get<{ id: number; name: string; price: number }>(
      'SELECT * FROM wishes WHERE id = ? AND user_id = ?',
      amount(body.wishId, 'souhait'),
      userId,
    );
    if (!wish) throw fail(404, 'Souhait introuvable');
    if (get('SELECT 1 FROM lines WHERE wish_id = ?', wish.id)) throw fail(409, 'Ce souhait est déjà prévu dans un mois');
    run(`INSERT INTO lines (month_id, name, amount, kind, wish_id) VALUES (?, ?, ?, 'purchase', ?)`, id, wish.name, wish.price, wish.id);
  } else {
    const monthBudgetId = body.monthBudgetId == null ? null : budgetOfMonth(id, body.monthBudgetId);
    run(
      `INSERT INTO lines (month_id, name, amount, kind, paid, month_budget_id) VALUES (?, ?, ?, 'extra', 1, ?)`,
      id,
      text(body.name, 'nom'),
      amount(body.amount, 'montant'),
      monthBudgetId,
    );
  }
  return c.json(loadMonth(id));
});

// ---------- Lignes ----------

export const lineRoutes = new Hono<Env>();

lineRoutes.patch('/:id', async (c) => {
  const line = ownLine(idParam(c.req.param('id')), c.var.user.id);
  const body = await readBody(c);
  transaction(() => {
    if (body.name !== undefined) run('UPDATE lines SET name = ? WHERE id = ?', text(body.name, 'nom'), line.id);
    if (body.amount !== undefined) run('UPDATE lines SET amount = ? WHERE id = ?', amount(body.amount, 'montant'), line.id);
    if (body.km !== undefined) {
      const f = parseFuel(line.fuel);
      if (!f) throw fail(400, "Cette ligne n'a pas de calcul essence");
      f.km = fuel({ ...f, km: body.km })!.km;
      run('UPDATE lines SET fuel = ?, amount = ? WHERE id = ?', JSON.stringify(f), round2((fuelCost(f) * line.share) / 100), line.id);
    }
    if (body.monthBudgetId !== undefined) {
      if (line.kind !== 'extra') throw fail(400, 'Seule une dépense ponctuelle peut être rattachée à un budget');
      const target = body.monthBudgetId === null ? null : budgetOfMonth(line.month_id, body.monthBudgetId);
      run('UPDATE lines SET month_budget_id = ? WHERE id = ?', target, line.id);
    }
    if (body.paid !== undefined) {
      const paid = body.paid === true ? 1 : 0;
      run('UPDATE lines SET paid = ? WHERE id = ?', paid, line.id);
      // Payer la ligne d'un souhait le marque comme acheté.
      if (line.wish_id !== null) run('UPDATE wishes SET done = ? WHERE id = ?', paid, line.wish_id);
    }
  });
  return c.json(loadMonth(line.month_id));
});

lineRoutes.delete('/:id', (c) => {
  const line = ownLine(idParam(c.req.param('id')), c.var.user.id);
  run('DELETE FROM lines WHERE id = ?', line.id);
  return c.json(loadMonth(line.month_id));
});

// ---------- Enveloppes de budget ----------

export const monthBudgetRoutes = new Hono<Env>();

monthBudgetRoutes.patch('/:id', async (c) => {
  const row = ownMonthBudget(idParam(c.req.param('id')), c.var.user.id);
  const body = await readBody(c);
  transaction(() => {
    if (body.name !== undefined) run('UPDATE month_budgets SET name = ? WHERE id = ?', text(body.name, 'nom'), row.id);
    if (body.amount !== undefined) {
      const value = amount(body.amount, 'montant');
      if (value < 0) throw fail(400, 'Le montant ne peut pas être négatif');
      run('UPDATE month_budgets SET amount = ? WHERE id = ?', value, row.id);
    }
  });
  return c.json(loadMonth(row.month_id));
});

// Les dépenses rattachées sont conservées (elles redeviennent de simples dépenses).
monthBudgetRoutes.delete('/:id', (c) => {
  const row = ownMonthBudget(idParam(c.req.param('id')), c.var.user.id);
  run('DELETE FROM month_budgets WHERE id = ?', row.id);
  return c.json(loadMonth(row.month_id));
});

// ---------- Entrées d'argent ponctuelles ----------

monthRoutes.post('/:month/incomes', async (c) => {
  const id = requireMonth(c.var.user.id, monthParam(c.req.param('month')));
  const body = await readBody(c);
  run('INSERT INTO incomes (month_id, name, amount) VALUES (?, ?, ?)', id, text(body.name, 'nom'), amount(body.amount, 'montant'));
  return c.json(loadMonth(id));
});

export const incomeRoutes = new Hono<Env>();

function ownIncome(incomeId: number, userId: number) {
  const income = get<{ id: number; month_id: number }>(
    'SELECT i.id, i.month_id FROM incomes i JOIN months m ON m.id = i.month_id WHERE i.id = ? AND m.user_id = ?',
    incomeId,
    userId,
  );
  if (!income) throw fail(404, 'Entrée introuvable');
  return income;
}

incomeRoutes.patch('/:id', async (c) => {
  const income = ownIncome(idParam(c.req.param('id')), c.var.user.id);
  const body = await readBody(c);
  if (body.name !== undefined) run('UPDATE incomes SET name = ? WHERE id = ?', text(body.name, 'nom'), income.id);
  if (body.amount !== undefined) run('UPDATE incomes SET amount = ? WHERE id = ?', amount(body.amount, 'montant'), income.id);
  return c.json(loadMonth(income.month_id));
});

incomeRoutes.delete('/:id', (c) => {
  const income = ownIncome(idParam(c.req.param('id')), c.var.user.id);
  run('DELETE FROM incomes WHERE id = ?', income.id);
  return c.json(loadMonth(income.month_id));
});
