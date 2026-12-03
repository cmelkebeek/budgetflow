import { Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Budget } from '../../../../shared/types';
import { EmptyState, IconChip, Skeleton } from '../../components/layout';
import { api } from '../../lib/api';
import { money } from '../../lib/format';
import { toastError } from '../../lib/toast';
import { BudgetForm } from './BudgetForm';

// Budgets modèles : chaque nouveau mois en reçoit une enveloppe, à laquelle tu rattaches tes dépenses.
export function BudgetsCard() {
  const [items, setItems] = useState<Budget[] | null>(null);
  const [editing, setEditing] = useState<Budget | 'new' | null>(null);

  useEffect(() => {
    api<Budget[]>('/budgets').then(setItems, toastError);
  }, []);

  const save = async (request: Promise<Budget[]>) => {
    try {
      setItems(await request);
      setEditing(null);
    } catch (e) {
      toastError(e);
    }
  };

  const remove = (b: Budget) => {
    if (confirm(`Supprimer le budget « ${b.name} » ? Les mois déjà créés ne sont pas modifiés.`)) {
      save(api(`/budgets/${b.id}`, { method: 'DELETE' }));
    }
  };

  return (
    <section className="card section">
      <header className="section-head">
        <h2>
          <IconChip tone="accent" size="small">
            <PiggyBank size={14} />
          </IconChip>
          Budgets
          {items && <span className="count">{items.length}</span>}
        </h2>
        <div className="section-total">
          <button className="ghost small" onClick={() => setEditing('new')}>
            <Plus size={14} /> Ajouter
          </button>
        </div>
      </header>
      <p className="muted section-empty">Des enveloppes mensuelles pour les dépenses qui ne se paient pas en une fois : essence, courses…</p>
      {!items ? (
        <Skeleton lines={2} />
      ) : items.length === 0 ? (
        <EmptyState icon={<PiggyBank size={22} />}>
          <p className="subtitle">Aucun budget pour l'instant.</p>
        </EmptyState>
      ) : (
        <ul className="rows">
          {items.map((b) => (
            <li className="row" key={b.id}>
              <span className="icon-chip tone-accent">
                <PiggyBank size={16} />
              </span>
              <div className="row-main">
                <span className="row-title">{b.name}</span>
              </div>
              <span className="amount-value">{money(b.amount)}</span>
              <button className="icon-btn" onClick={() => setEditing(b)} aria-label="Modifier">
                <Pencil size={16} />
              </button>
              <button className="icon-btn danger" onClick={() => remove(b)} aria-label="Supprimer">
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <BudgetForm initial={editing === 'new' ? null : editing} onSave={save} onClose={() => setEditing(null)} />}
    </section>
  );
}
