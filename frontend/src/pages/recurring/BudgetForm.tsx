import { type FormEvent, useState } from 'react';
import type { Budget } from '../../../../shared/types';
import { Spinner } from '../../components/feedback';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
import { parseAmount, toInput } from '../../lib/format';

// Création / modification d'un budget modèle : un nom et une enveloppe mensuelle.
export function BudgetForm({ initial, onSave, onClose }: {
  initial: Budget | null;
  onSave: (request: Promise<Budget[]>) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? toInput(initial.amount) : '');
  const value = parseAmount(amount);
  const valid = name.trim() !== '' && value !== null && value >= 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    onSave(
      api(initial ? `/budgets/${initial.id}` : '/budgets', { method: initial ? 'PUT' : 'POST', body: { name, amount: value } }),
    ).finally(() => setBusy(false));
  };

  return (
    <Modal title={initial ? 'Modifier le budget' : 'Nouveau budget'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          Nom
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Essence, courses…" autoFocus />
        </label>
        <label className="field">
          Enveloppe par mois
          <span className="input-suffix">
            <input className="amount" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <span>€</span>
          </span>
        </label>
        <footer className="form-actions">
          <button type="button" className="ghost" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={!valid || busy}>
            {busy && <Spinner />} Enregistrer
          </button>
        </footer>
      </form>
    </Modal>
  );
}
