import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Gift,
  type LucideIcon,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Repeat,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import {
  budgetLeft,
  type Income,
  type Line,
  type LineKind,
  type Month,
  type MonthBudget,
  type MonthResponse,
  monthSpent,
  monthUnpaid,
  totalIncome,
  type Wish,
} from '../../../../shared/types';
import { api } from '../../lib/api';
import { BudgetBar } from '../../components/charts';
import { Spinner } from '../../components/feedback';
import { AmountInput, CheckButton, TextInput } from '../../components/inputs';
import { EmptyState, IconChip, PageHeader, Skeleton, type Tone } from '../../components/layout';
import { Modal } from '../../components/Modal';
import { currentMonth, money, monthLabel, parseAmount, shiftMonth, toInput } from '../../lib/format';
import { toastError } from '../../lib/toast';

type Apply = (request: Promise<Month>) => Promise<boolean>;

// Même ordre et mêmes couleurs dans la barre, la légende et les sections.
const SECTIONS: { kind: LineKind; title: string; color: string; tone: Tone; icon: LucideIcon }[] = [
  { kind: 'recurring', title: 'Charges', color: '--series-1', tone: 'blue', icon: Repeat },
  { kind: 'purchase', title: 'Souhaits', color: '--series-2', tone: 'orange', icon: Gift },
  { kind: 'extra', title: 'Autres dépenses', color: '--series-3', tone: 'aqua', icon: Receipt },
];

const section = (kind: LineKind) => SECTIONS.find((s) => s.kind === kind)!;

// Les budgets ont leur propre section et leur propre couleur dans la barre.
const BUDGET_COLOR = '--series-4';

const sum = (items: { amount: number }[]) => items.reduce((total, l) => total + l.amount, 0);

export function MonthPage({ month, onMonthChange }: { month: string; onMonthChange: (month: string) => void }) {
  const [data, setData] = useState<MonthResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setFailed(false);
    api<MonthResponse>(`/months/${month}`).then(
      (d) => !cancelled && setData(d),
      (e) => {
        if (cancelled) return;
        setFailed(true);
        toastError(e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [month]);

  const apply: Apply = (request) =>
    request.then(
      (m) => {
        setData((d) => d && { ...d, month: m });
        return true;
      },
      (e) => {
        toastError(e);
        return false;
      },
    );

  const isCurrent = month === currentMonth();

  return (
    <>
      <PageHeader
        title={monthLabel(month)}
        subtitle={isCurrent ? 'Mois en cours' : 'Mois passé ou à venir'}
        icon={<CalendarDays size={20} />}
        leading={
          !isCurrent && (
            <button className="ghost" onClick={() => onMonthChange(currentMonth())}>
              Aujourd'hui
            </button>
          )
        }
        actions={
          <>
            <button className="icon-btn bordered" onClick={() => onMonthChange(shiftMonth(month, -1))} aria-label="Mois précédent">
              <ChevronLeft size={18} />
            </button>
            <button className="icon-btn bordered" onClick={() => onMonthChange(shiftMonth(month, 1))} aria-label="Mois suivant">
              <ChevronRight size={18} />
            </button>
          </>
        }
      />
      {failed ? (
        <div className="card">
          <EmptyState icon={<TriangleAlert size={22} />}>Impossible de charger ce mois.</EmptyState>
        </div>
      ) : !data ? (
        <MonthSkeleton />
      ) : data.month ? (
        <MonthDetails data={data.month} apply={apply} onDeleted={setData} />
      ) : (
        <CreateMonth month={month} suggestedIncome={data.suggestedIncome} apply={apply} />
      )}
    </>
  );
}

// Même silhouette que la page chargée, pour que rien ne saute à l'arrivée des données.
const MonthSkeleton = () => (
  <div className="stack-lg" aria-busy="true" aria-label="Chargement du mois">
    <div className="card hero">
      <div className="skeleton-line short" />
      <div className="skeleton-line hero-value-skel" />
      <div className="skeleton-line bar" />
      <div className="stats">
        {[0, 1, 2].map((i) => (
          <div key={i} className="stat">
            <div className="skeleton-line short" />
            <div className="skeleton-line medium" />
          </div>
        ))}
      </div>
    </div>
    <Skeleton lines={5} />
  </div>
);

function CreateMonth({ month, suggestedIncome, apply }: { month: string; suggestedIncome: number; apply: Apply }) {
  const [income, setIncome] = useState(suggestedIncome ? toInput(suggestedIncome) : '');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = parseAmount(income);
    if (value === null) return toastError(new Error('Indique ton revenu du mois'));
    setBusy(true);
    // En cas de succès le composant disparaît (le mois existe) : on ne remet busy à false qu'en cas d'échec.
    if (!(await apply(api(`/months/${month}`, { method: 'POST', body: { income: value } })))) setBusy(false);
  };

  return (
    <form className="card" onSubmit={submit}>
      <EmptyState icon={<CalendarPlus size={22} />}>
        <h2>Nouveau mois</h2>
        <p className="subtitle">Il sera créé avec tes charges récurrentes, que tu pourras ajuster ensuite.</p>
        <div className="inline-form">
          <label className="field">
            Revenu du mois
            <input className="amount" inputMode="decimal" placeholder="0,00" value={income} onChange={(e) => setIncome(e.target.value)} autoFocus />
          </label>
          <button type="submit" className="primary" disabled={busy}>
            {busy && <Spinner />} Créer {monthLabel(month)}
          </button>
        </div>
      </EmptyState>
    </form>
  );
}

function MonthDetails({ data, apply, onDeleted }: { data: Month; apply: Apply; onDeleted: (response: MonthResponse) => void }) {
  const [syncing, setSyncing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const income = totalIncome(data);
  const spent = monthSpent(data);
  const remaining = income - spent;
  // Les dépenses rattachées à un budget sont comptées dans leur enveloppe, pas ligne par ligne.
  const plainLines = data.lines.filter((l) => l.monthBudgetId === null);
  const paidCount = plainLines.filter((l) => l.paid).length;
  const byKind = (kind: LineKind) => data.lines.filter((l) => l.kind === kind);
  const plainByKind = (kind: LineKind) => plainLines.filter((l) => l.kind === kind);

  return (
    <div className="stack-lg">
      <section className="card hero">
        <div className="hero-head">
          <div>
            <span className="eyebrow">Reste ce mois-ci</span>
            <div className={remaining < 0 ? 'hero-value critical' : 'hero-value'}>
              {remaining < 0 && <TriangleAlert size={32} aria-label="Dépassement" />}
              {money(remaining)}
            </div>
          </div>
          {remaining < 0 ? (
            <span className="status-pill tone-critical">
              <TriangleAlert size={14} /> Dépassement
            </span>
          ) : (
            <span className="status-pill tone-good">
              <CircleCheck size={14} /> Dans le vert
            </span>
          )}
        </div>
        <BudgetBar
          income={income}
          segments={[
            ...SECTIONS.map((s) => ({ key: s.kind, label: s.title, value: sum(plainByKind(s.kind)), color: s.color })),
            { key: 'budgets', label: 'Budgets', value: sum(data.budgets.map((b) => ({ amount: Math.max(b.amount, b.spent) }))), color: BUDGET_COLOR },
          ]}
        />
        <div className="stats">
          <div className="stat">
            <IconChip tone="good">
              <ArrowDownLeft size={16} />
            </IconChip>
            <div className="stat-body">
              <span className="stat-label">Revenu</span>
              <AmountInput
                className="stat-input"
                label="Revenu"
                value={data.income}
                onCommit={(income) => apply(api(`/months/${data.month}`, { method: 'PATCH', body: { income } }))}
              />
              {data.incomes.length > 0 && <span className="stat-hint">+ {money(sum(data.incomes))} d'entrées</span>}
            </div>
          </div>
          <div className="stat">
            <IconChip tone="orange">
              <ArrowUpRight size={16} />
            </IconChip>
            <div className="stat-body">
              <span className="stat-label">Dépenses</span>
              <span className="stat-value">{money(spent)}</span>
            </div>
          </div>
          <div className="stat">
            <IconChip tone="blue">
              <Clock size={16} />
            </IconChip>
            <div className="stat-body">
              <span className="stat-label">Encore à payer</span>
              <span className="stat-value">{money(monthUnpaid(data))}</span>
              <span className="progress" aria-label={`${paidCount} lignes payées sur ${plainLines.length}`}>
                <span style={{ width: `${plainLines.length ? (paidCount / plainLines.length) * 100 : 0}%` }} />
              </span>
              <span className="stat-hint">
                {paidCount}/{plainLines.length} payées
              </span>
            </div>
          </div>
        </div>
      </section>

      <IncomeSection data={data} apply={apply} />
      <Section
        kind="recurring"
        lines={byKind('recurring')}
        apply={apply}
        action={
          <button
            className="ghost small"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              await apply(api(`/months/${data.month}/sync`, { method: 'POST' }));
              setSyncing(false);
            }}
            title="Met à jour les charges non payées et ajoute les nouvelles"
          >
            <RefreshCw size={14} className={syncing ? 'spin' : undefined} /> Mettre à jour
          </button>
        }
        empty="Aucune charge. Ajoute-les dans l'onglet Charges."
      />
      {data.budgets.length > 0 && <BudgetsSection budgets={data.budgets} apply={apply} />}
      <Section kind="purchase" lines={byKind('purchase')} apply={apply} empty="Aucun souhait prévu ce mois-ci.">
        <AddWish data={data} apply={apply} />
      </Section>
      <Section kind="extra" lines={byKind('extra')} budgets={data.budgets} apply={apply} empty="Rien d'autre pour l'instant.">
        <AddExpense data={data} apply={apply} />
      </Section>
      <button className="text-danger" onClick={() => setConfirmDelete(true)}>
        <Trash2 size={15} /> Supprimer ce mois
      </button>
      {confirmDelete && <DeleteMonthDialog data={data} onClose={() => setConfirmDelete(false)} onDeleted={onDeleted} />}
    </div>
  );
}

// Carte d'une section du mois : en-tête (icône, titre, nombre, total), lignes ou message vide, puis formulaire d'ajout.
function SectionCard({ title, tone, icon, count, total, action, empty, rows, children }: {
  title: string;
  tone: Tone;
  icon: ReactNode;
  count: number;
  total: ReactNode;
  action?: ReactNode;
  empty: string;
  rows: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="card section">
      <header className="section-head">
        <h2>
          <IconChip tone={tone} size="small">
            {icon}
          </IconChip>
          {title}
          <span className="count">{count}</span>
        </h2>
        <div className="section-total">
          {action}
          <strong>{total}</strong>
        </div>
      </header>
      {count > 0 ? <ul className="rows">{rows}</ul> : <p className="muted section-empty">{empty}</p>}
      {children}
    </section>
  );
}

function Section({ kind, lines, budgets, apply, action, empty, children }: {
  kind: LineKind;
  lines: Line[];
  budgets?: MonthBudget[];
  apply: Apply;
  action?: ReactNode;
  empty: string;
  children?: ReactNode;
}) {
  const { title, tone, icon: Icon } = section(kind);
  return (
    <SectionCard
      title={title}
      tone={tone}
      icon={<Icon size={14} />}
      count={lines.length}
      total={money(sum(lines))}
      action={action}
      empty={empty}
      rows={lines.map((line) => (
        <LineRow key={line.id} line={line} budgets={budgets} apply={apply} />
      ))}
    >
      {children}
    </SectionCard>
  );
}

// Virements reçus, remboursements… : ils s'ajoutent au revenu du mois.
function IncomeSection({ data, apply }: { data: Month; apply: Apply }) {
  return (
    <SectionCard
      title="Entrées d'argent"
      tone="good"
      icon={<ArrowDownLeft size={14} />}
      count={data.incomes.length}
      total={`+ ${money(sum(data.incomes))}`}
      empty="Un virement reçu, un remboursement ? Ajoute-le ici, il s'ajoute à ton revenu du mois."
      rows={data.incomes.map((income) => (
        <IncomeRow key={income.id} income={income} apply={apply} />
      ))}
    >
      <AddRow
        placeholder="Ajouter une entrée (virement, remboursement…)"
        onAdd={(name, amount) => apply(api(`/months/${data.month}/incomes`, { method: 'POST', body: { name, amount } }))}
      />
    </SectionCard>
  );
}

function IncomeRow({ income, apply }: { income: Income; apply: Apply }) {
  const patch = (body: object) => apply(api(`/incomes/${income.id}`, { method: 'PATCH', body }));

  return (
    <li className="row">
      <span className="row-mark tone-good" aria-hidden="true">
        <ArrowDownLeft size={18} />
      </span>
      <div className="row-main">
        <TextInput label="Nom" value={income.name} onCommit={(name) => patch({ name })} />
      </div>
      <AmountInput label="Montant" value={income.amount} onCommit={(amount) => patch({ amount })} />
      <button className="icon-btn danger" onClick={() => apply(api(`/incomes/${income.id}`, { method: 'DELETE' }))} aria-label="Supprimer">
        <Trash2 size={16} />
      </button>
    </li>
  );
}

function LineRow({ line, budgets = [], apply }: { line: Line; budgets?: MonthBudget[]; apply: Apply }) {
  const patch = (body: object) => apply(api(`/lines/${line.id}`, { method: 'PATCH', body }));

  return (
    <li className={line.paid ? 'row paid' : 'row'}>
      <CheckButton checked={line.paid} onChange={(paid) => patch({ paid })} label={line.paid ? 'Marquer non payé' : 'Marquer payé'} />
      <div className="row-main">
        <TextInput label="Nom" value={line.name} onCommit={(name) => patch({ name })} />
        <div className="row-meta">
          {line.share < 100 && <span className="badge tone-blue">ma part {line.share} %</span>}
          {line.kind === 'extra' && budgets.length > 0 && (
            <select
              className={`badge badge-select${line.monthBudgetId === null ? '' : ' tone-accent'}`}
              value={line.monthBudgetId ?? ''}
              onChange={(e) => patch({ monthBudgetId: e.target.value === '' ? null : Number(e.target.value) })}
              aria-label="Budget"
            >
              <option value="">Aucun budget</option>
              {budgets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {line.fuel && (
            <label className="badge km">
              <AmountInput plain className="km-input" label="Kilomètres" value={line.fuel.km} onCommit={(km) => patch({ km })} /> km
            </label>
          )}
        </div>
      </div>
      {line.fuel ? (
        <span className="amount-value">{money(line.amount)}</span>
      ) : (
        <AmountInput label="Montant" value={line.amount} onCommit={(amount) => patch({ amount })} />
      )}
      <button className="icon-btn danger" onClick={() => apply(api(`/lines/${line.id}`, { method: 'DELETE' }))} aria-label="Supprimer">
        <Trash2 size={16} />
      </button>
    </li>
  );
}

// Ligne d'ajout « nom + montant » en bas d'une section.
function AddRow({ placeholder, onAdd, before }: { placeholder: string; onAdd: (name: string, amount: number) => Promise<boolean>; before?: ReactNode }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    if (!name.trim() || value === null) return;
    if (await onAdd(name, value)) {
      setName('');
      setAmount('');
    }
  };

  return (
    <form className="add-row" onSubmit={submit}>
      <Plus size={16} className="muted" />
      <input placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} />
      <input className="amount" placeholder="0,00" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      {before}
      <button type="submit" className="primary small" disabled={!name.trim() || parseAmount(amount) === null}>
        Ajouter
      </button>
    </form>
  );
}

// Dépense ponctuelle, éventuellement rattachée à un budget du mois (le choix est gardé pour enchaîner les saisies).
function AddExpense({ data, apply }: { data: Month; apply: Apply }) {
  const [budgetId, setBudgetId] = useState('');
  // Si l'enveloppe choisie disparaît, on revient à « Aucun budget ».
  const selected = data.budgets.some((b) => String(b.id) === budgetId) ? budgetId : '';

  return (
    <AddRow
      placeholder="Ajouter une dépense…"
      before={
        data.budgets.length > 0 && (
          <select value={selected} onChange={(e) => setBudgetId(e.target.value)} aria-label="Budget">
            <option value="">Aucun budget</option>
            {data.budgets.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )
      }
      onAdd={(name, amount) =>
        apply(api(`/months/${data.month}/lines`, { method: 'POST', body: { name, amount, monthBudgetId: selected === '' ? undefined : Number(selected) } }))
      }
    />
  );
}

// Enveloppes du mois : ce qui est dépensé, ce qu'il reste, et le montant de l'enveloppe (modifiable pour ce mois).
function BudgetsSection({ budgets, apply }: { budgets: MonthBudget[]; apply: Apply }) {
  return (
    <SectionCard
      title="Budgets"
      tone="accent"
      icon={<PiggyBank size={14} />}
      count={budgets.length}
      total={money(sum(budgets))}
      empty=""
      rows={budgets.map((b) => (
        <BudgetRow key={b.id} budget={b} apply={apply} />
      ))}
    />
  );
}

function BudgetRow({ budget, apply }: { budget: MonthBudget; apply: Apply }) {
  const patch = (body: object) => apply(api(`/month-budgets/${budget.id}`, { method: 'PATCH', body }));
  const left = budgetLeft(budget);
  const over = left < 0;
  const ratio = budget.amount > 0 ? Math.min(budget.spent / budget.amount, 1) : budget.spent > 0 ? 1 : 0;

  return (
    <li className="row">
      <span className="row-mark tone-accent" aria-hidden="true">
        <PiggyBank size={18} />
      </span>
      <div className="row-main">
        <TextInput label="Nom" value={budget.name} onCommit={(name) => patch({ name })} />
        <span className={over ? 'budget-meter over' : 'budget-meter'} role="img" aria-label={`${money(budget.spent)} dépensés sur ${money(budget.amount)}`}>
          <span style={{ width: `${ratio * 100}%` }} />
        </span>
        <span className={over ? 'budget-left over' : 'budget-left'}>
          {money(budget.spent)} dépensés · {over ? `dépassé de ${money(-left)}` : `il te reste ${money(left)}`}
        </span>
      </div>
      <AmountInput label="Enveloppe" value={budget.amount} onCommit={(amount) => patch({ amount })} />
      <button className="icon-btn danger" onClick={() => apply(api(`/month-budgets/${budget.id}`, { method: 'DELETE' }))} aria-label="Supprimer">
        <Trash2 size={16} />
      </button>
    </li>
  );
}

function AddWish({ data, apply }: { data: Month; apply: Apply }) {
  const [wishes, setWishes] = useState<Wish[]>([]);

  // Recharge la liste quand les lignes changent, pour masquer les souhaits déjà prévus.
  useEffect(() => {
    api<Wish[]>('/wishes').then(setWishes, () => setWishes([]));
  }, [data.lines.length]);

  const available = wishes.filter((w) => !w.done && !w.plannedMonth);
  if (available.length === 0) return null;

  return (
    <div className="add-row">
      <Plus size={16} className="muted" />
      <select
        value=""
        onChange={(e) => apply(api(`/months/${data.month}/lines`, { method: 'POST', body: { wishId: Number(e.target.value) } }))}
        aria-label="Ajouter un souhait de ta liste"
      >
        <option value="">Ajouter un souhait de ta liste…</option>
        {available.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name} — {money(w.price)}
          </option>
        ))}
      </select>
    </div>
  );
}

// Confirmation avant suppression : rappelle ce qui part avec le mois et ce qui est conservé.
function DeleteMonthDialog({ data, onClose, onDeleted }: { data: Month; onClose: () => void; onDeleted: (response: MonthResponse) => void }) {
  const [busy, setBusy] = useState(false);
  const wishes = data.lines.filter((l) => l.kind === 'purchase').length;
  const count = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
  // Ce qui part avec le mois, sans citer ce qui est vide.
  const parts = [
    'le revenu',
    data.lines.length > 0 && count(data.lines.length, 'ligne'),
    data.incomes.length > 0 && `${count(data.incomes.length, 'entrée')} d'argent`,
  ].filter((p) => typeof p === 'string');
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : parts[0];

  const remove = async () => {
    setBusy(true);
    try {
      onDeleted(await api<MonthResponse>(`/months/${data.month}`, { method: 'DELETE' }));
    } catch (e) {
      toastError(e);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Supprimer ${monthLabel(data.month)} ?`} onClose={onClose}>
      <div className="form">
        <p className="subtitle">
          Tout le mois sera supprimé définitivement : {listed}.
          {wishes > 0 && ` ${wishes > 1 ? 'Les souhaits prévus redeviendront' : 'Le souhait prévu redeviendra'} à prévoir.`} Tes charges
          récurrentes ne changent pas.
        </p>
        <footer className="form-actions">
          <button type="button" className="ghost" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="primary danger" onClick={remove} disabled={busy}>
            {busy && <Spinner />} Supprimer
          </button>
        </footer>
      </div>
    </Modal>
  );
}
