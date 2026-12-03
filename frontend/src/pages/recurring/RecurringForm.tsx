import { Fuel as FuelIcon, PiggyBank } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { type Budget, type Fuel, fuelCost, type Recurring, round2 } from '../../../../shared/types';
import { Spinner } from '../../components/feedback';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
import { money, parseAmount, toInput } from '../../lib/format';

const DEFAULT_FUEL: Fuel = { km: 1000, consumption: 5, pricePerLiter: 1.9, extra: 0 };

// Création / modification d'une charge : montant fixe ou calcul essence, et « ma part » en %.
// Une charge peut être un budget (essence, courses…) : une enveloppe mensuelle qu'on dépense au fil du mois.
export function RecurringForm({ initial, initialBudget, onSave, onSaveBudget, onClose }: {
  initial: Recurring | null;
  initialBudget: Budget | null;
  onSave: (request: Promise<Recurring[]>) => Promise<void>;
  onSaveBudget: (request: Promise<Budget[]>) => Promise<void>;
  onClose: () => void;
}) {
  const editing = initial !== null || initialBudget !== null;
  const [isBudget, setIsBudget] = useState(initialBudget !== null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(initial?.name ?? initialBudget?.name ?? '');
  const [amount, setAmount] = useState(initial && !initial.fuel ? toInput(initial.amount) : initialBudget ? toInput(initialBudget.amount) : '');
  const [useFuel, setUseFuel] = useState(initial?.fuel != null);
  const [share, setShare] = useState(toInput(initial?.share ?? 100));
  const [fuel, setFuel] = useState<Record<keyof Fuel, string>>(() => {
    const f = initial?.fuel ?? DEFAULT_FUEL;
    return { km: toInput(f.km), consumption: toInput(f.consumption), pricePerLiter: toInput(f.pricePerLiter), extra: toInput(f.extra) };
  });

  const parsedFuel = Object.fromEntries(Object.entries(fuel).map(([k, v]) => [k, parseAmount(v)])) as Record<keyof Fuel, number | null>;
  const fuelValid = Object.values(parsedFuel).every((v) => v !== null);
  const total = useFuel && !isBudget ? (fuelValid ? fuelCost(parsedFuel as Fuel) : null) : parseAmount(amount);
  const sharePercent = parseAmount(share);
  const valid = isBudget
    ? name.trim() !== '' && total !== null && total >= 0
    : name.trim() !== '' && total !== null && sharePercent !== null && sharePercent > 0 && sharePercent <= 100;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    if (isBudget) {
      onSaveBudget(
        api(initialBudget ? `/budgets/${initialBudget.id}` : '/budgets', { method: initialBudget ? 'PUT' : 'POST', body: { name, amount: total } }),
      ).finally(() => setBusy(false));
      return;
    }
    onSave(
      api(initial ? `/recurring/${initial.id}` : '/recurring', {
        method: initial ? 'PUT' : 'POST',
        body: { name, amount: total, share: sharePercent, fuel: useFuel ? parsedFuel : null },
      }),
    ).finally(() => setBusy(false));
  };

  const fuelField = (key: keyof Fuel, label: string, suffix: string) => (
    <label className="field">
      {label}
      <span className="input-suffix">
        <input className="amount" inputMode="decimal" value={fuel[key]} onChange={(e) => setFuel({ ...fuel, [key]: e.target.value })} />
        <span>{suffix}</span>
      </span>
    </label>
  );

  return (
    <Modal title={editing ? (isBudget ? 'Modifier le budget' : 'Modifier la charge') : 'Nouvelle charge'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          Nom
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={isBudget ? 'Essence, courses…' : 'Loyer, Netflix…'} autoFocus />
        </label>

        {!editing && (
          <div className="segmented" role="radiogroup" aria-label="Type de charge">
            <button type="button" role="radio" aria-checked={!isBudget} className={!isBudget ? 'active' : ''} onClick={() => setIsBudget(false)}>
              Payée en une fois
            </button>
            <button type="button" role="radio" aria-checked={isBudget} className={isBudget ? 'active' : ''} onClick={() => setIsBudget(true)}>
              <PiggyBank size={14} /> Budget
            </button>
          </div>
        )}
        {isBudget && <p className="subtitle">Une enveloppe par mois, dépensée au fil de l'eau : tu y rattaches tes dépenses et tu vois ce qu'il te reste.</p>}

        {!isBudget && (
        <div className="segmented" role="radiogroup" aria-label="Type de montant">
          <button type="button" role="radio" aria-checked={!useFuel} className={!useFuel ? 'active' : ''} onClick={() => setUseFuel(false)}>
            Montant fixe
          </button>
          <button type="button" role="radio" aria-checked={useFuel} className={useFuel ? 'active' : ''} onClick={() => setUseFuel(true)}>
            <FuelIcon size={14} /> Essence (km)
          </button>
        </div>
        )}

        {useFuel && !isBudget ? (
          <div className="grid-2">
            {fuelField('km', 'Kilomètres par mois', 'km')}
            {fuelField('consumption', 'Consommation', 'L/100')}
            {fuelField('pricePerLiter', 'Prix du litre', '€')}
            {fuelField('extra', 'Supplément fixe', '€')}
          </div>
        ) : (
          <label className="field">
            {isBudget ? 'Enveloppe par mois' : 'Montant total'}
            <span className="input-suffix">
              <input className="amount" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <span>€</span>
            </span>
          </label>
        )}

        {!isBudget && (
        <div className="field">
          Ma part
          <div className="share-row">
            <span className="input-suffix">
              <input className="amount" inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} aria-label="Ma part" />
              <span>%</span>
            </span>
            {[100, 50].map((p) => (
              <button type="button" key={p} className={sharePercent === p ? 'chip active' : 'chip'} onClick={() => setShare(String(p))}>
                {p === 100 ? 'Tout' : 'Moitié'}
              </button>
            ))}
          </div>
        </div>
        )}

        <div className="preview">
          <span>{isBudget ? 'Enveloppe chaque mois' : 'Ma part chaque mois'}</span>
          <strong>{valid ? money(isBudget ? total! : round2((total! * sharePercent!) / 100)) : '—'}</strong>
        </div>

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
