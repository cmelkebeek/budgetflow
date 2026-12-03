import { Fuel as FuelIcon, Pencil, PiggyBank, Plus, Repeat, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type Budget, type Recurring, round2 } from '../../../../shared/types';
import { EmptyState, PageHeader, Skeleton } from '../../components/layout';
import { api } from '../../lib/api';
import { money, toInput } from '../../lib/format';
import { toastError } from '../../lib/toast';
import { RecurringForm } from './RecurringForm';

const myPart = (r: Recurring) => round2((r.amount * r.share) / 100);

type Editing = { recurring: Recurring | null; budget: Budget | null } | null;

export function RecurringPage() {
  const [items, setItems] = useState<Recurring[] | null>(null);
  const [budgets, setBudgets] = useState<Budget[] | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  useEffect(() => {
    api<Recurring[]>('/recurring').then(setItems, toastError);
    api<Budget[]>('/budgets').then(setBudgets, toastError);
  }, []);

  const save = async (request: Promise<Recurring[]>) => {
    try {
      setItems(await request);
      setEditing(null);
    } catch (e) {
      toastError(e);
    }
  };

  const saveBudget = async (request: Promise<Budget[]>) => {
    try {
      setBudgets(await request);
      setEditing(null);
    } catch (e) {
      toastError(e);
    }
  };

  const remove = (r: Recurring) => {
    if (confirm(`Supprimer « ${r.name} » ? Les mois déjà créés ne sont pas modifiés.`)) {
      save(api(`/recurring/${r.id}`, { method: 'DELETE' }));
    }
  };

  const removeBudget = (b: Budget) => {
    if (confirm(`Supprimer le budget « ${b.name} » ? Les mois déjà créés ne sont pas modifiés.`)) {
      saveBudget(api(`/budgets/${b.id}`, { method: 'DELETE' }));
    }
  };

  const loaded = items && budgets;
  const empty = loaded && items.length === 0 && budgets.length === 0;
  const monthly = loaded ? items.reduce((t, r) => t + myPart(r), 0) + budgets.reduce((t, b) => t + b.amount, 0) : 0;

  return (
    <>
      <PageHeader
        title="Charges récurrentes"
        icon={<Repeat size={20} />}
        tone="blue"
        subtitle={loaded && !empty ? `${money(monthly)} par mois, recopiées dans chaque nouveau mois` : 'Recopiées dans chaque nouveau mois'}
        actions={
          <button className="primary" onClick={() => setEditing({ recurring: null, budget: null })}>
            <Plus size={16} /> Ajouter
          </button>
        }
      />
      {!loaded ? (
        <Skeleton />
      ) : empty ? (
        <div className="card">
          <EmptyState icon={<Repeat size={22} />}>
            <h2>Aucune charge</h2>
            <p className="subtitle">Loyer, abonnements, assurance, essence… tout ce qui revient chaque mois.</p>
          </EmptyState>
        </div>
      ) : (
        <ul className="card rows">
          {items.map((r) => (
            <li className="row" key={`r${r.id}`}>
              <span className="icon-chip tone-blue">{r.fuel ? <FuelIcon size={16} /> : <Repeat size={16} />}</span>
              <div className="row-main">
                <span className="row-title">{r.name}</span>
                <span className="row-meta">
                  {r.fuel && (
                    <span>
                      {r.fuel.km} km · {toInput(r.fuel.consumption)} L/100 · {toInput(r.fuel.pricePerLiter)} €/L
                    </span>
                  )}
                  {r.share < 100 && (
                    <span>
                      {r.share} % de {money(r.amount)}
                    </span>
                  )}
                </span>
              </div>
              <span className="amount-value">{money(myPart(r))}</span>
              <button className="icon-btn" onClick={() => setEditing({ recurring: r, budget: null })} aria-label="Modifier">
                <Pencil size={16} />
              </button>
              <button className="icon-btn danger" onClick={() => remove(r)} aria-label="Supprimer">
                <Trash2 size={16} />
              </button>
            </li>
          ))}
          {budgets.map((b) => (
            <li className="row" key={`b${b.id}`}>
              <span className="icon-chip tone-accent">
                <PiggyBank size={16} />
              </span>
              <div className="row-main">
                <span className="row-title">{b.name}</span>
                <span className="row-meta">
                  <span className="badge tone-accent">budget</span>
                </span>
              </div>
              <span className="amount-value">{money(b.amount)}</span>
              <button className="icon-btn" onClick={() => setEditing({ recurring: null, budget: b })} aria-label="Modifier">
                <Pencil size={16} />
              </button>
              <button className="icon-btn danger" onClick={() => removeBudget(b)} aria-label="Supprimer">
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RecurringForm
          initial={editing.recurring}
          initialBudget={editing.budget}
          onSave={save}
          onSaveBudget={saveBudget}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
