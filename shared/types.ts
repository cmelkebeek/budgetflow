// Types et calculs partagés entre le serveur et le front.

export interface User {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  twoFactor: boolean;
}

export interface TotpSetup {
  secret: string;
  uri: string;
}

export interface Passkey {
  id: string;
  name: string;
  domain: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface Security {
  passkeys: Passkey[];
  recoveryCodesLeft: number;
  mailEnabled: boolean;
}

export interface Fuel {
  km: number;
  consumption: number; // L/100 km
  pricePerLiter: number;
  extra: number; // montant fixe ajouté (marge, recharge…)
}

export interface Recurring {
  id: number;
  name: string;
  amount: number; // montant total
  share: number; // ma part en %, ex. 50 pour un loyer divisé par deux
  fuel: Fuel | null;
}

export type LineKind = 'recurring' | 'purchase' | 'extra';

export interface Line {
  id: number;
  name: string;
  amount: number; // ma part
  paid: boolean;
  kind: LineKind;
  share: number;
  fuel: Fuel | null;
  recurringId: number | null;
  wishId: number | null;
  monthBudgetId: number | null; // enveloppe de budget à laquelle la dépense est rattachée
}

// Budget modèle : recopié en enveloppe dans chaque nouveau mois.
export interface Budget {
  id: number;
  name: string;
  amount: number; // enveloppe mensuelle
}

// Enveloppe d'un mois. Le montant est figé comme celui d'une ligne.
export interface MonthBudget {
  id: number;
  name: string;
  amount: number;
  budgetId: number | null;
  spent: number; // somme des dépenses rattachées
}

// Entrée d'argent ponctuelle (virement reçu, remboursement…), qui s'ajoute au revenu du mois.
export interface Income {
  id: number;
  name: string;
  amount: number;
}

export interface Month {
  month: string; // AAAA-MM
  income: number; // revenu habituel (salaire…)
  incomes: Income[];
  budgets: MonthBudget[];
  lines: Line[];
}

export interface MonthResponse {
  month: Month | null;
  suggestedIncome: number;
}

export interface MonthSummary {
  month: string;
  income: number; // revenu + entrées ponctuelles
  spent: number;
  unpaid: number;
}

export type Priority = 1 | 2 | 3; // haute, normale, basse

export interface Wish {
  id: number;
  name: string;
  price: number;
  priority: Priority;
  url: string | null;
  done: boolean;
  plannedMonth: string | null;
}

export const totalIncome = (m: Month) => m.income + m.incomes.reduce((t, i) => t + i.amount, 0);

export const round2 = (n: number) => Math.round(n * 100) / 100;

export const fuelCost = (f: Fuel) => round2((f.km * f.consumption) / 100 * f.pricePerLiter + f.extra);

const unbudgeted = (m: Month) => m.lines.filter((l) => l.monthBudgetId === null);

// Une enveloppe compte en entier tant qu'elle n'est pas dépassée, puis pour le réel. Ses dépenses ne sont pas recomptées.
export const monthSpent = (m: Month) =>
  round2(unbudgeted(m).reduce((t, l) => t + l.amount, 0) + m.budgets.reduce((t, b) => t + Math.max(b.amount, b.spent), 0));

// À payer : les lignes non payées, plus la part d'enveloppe pas encore dépensée.
export const monthUnpaid = (m: Month) =>
  round2(
    unbudgeted(m).reduce((t, l) => (l.paid ? t : t + l.amount), 0) + m.budgets.reduce((t, b) => t + Math.max(0, b.amount - b.spent), 0),
  );

export const budgetLeft = (b: MonthBudget) => round2(b.amount - b.spent);
