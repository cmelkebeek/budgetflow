# Budgets (enveloppes mensuelles) — conception

## Intention
Certaines dépenses (essence, courses) ne se paient pas en une fois. L'utilisateur veut définir une enveloppe
(ex. « Essence : 200 € »), y rattacher ses dépenses au fil du mois, et voir combien il lui reste.

## Objectifs
- Dans le formulaire d'une charge récurrente, un interrupteur « C'est un budget ». Le formulaire reste le même
  (montant fixe ou essence par km, ma part) : le montant calculé, ma part comprise, devient l'enveloppe du mois.
- À la saisie d'une dépense dans « Autres dépenses », choisir un budget (facultatif).
- Sur le mois : chaque budget affiche dépensé / enveloppe et ce qu'il reste (ou le dépassement).

## Hors périmètre
- Le calcul d'essence par km des charges récurrentes reste inchangé.
- Pas de rattachement des charges récurrentes ni des souhaits à un budget.
- Pas de report du reste d'un mois sur l'autre.

## Approches considérées
1. **Budgets modèles recopiés chaque mois** (retenue) : même mécanique que les charges récurrentes, montant figé
   par mois pour l'historique. Une gestion de plus à écrire, mais rien à ressaisir.
2. Budgets créés à la main chaque mois : plus léger, mais à retaper tous les mois.

## Conception
- **Données** : colonne `recurring.is_budget` ; table `month_budgets` (enveloppe d'un mois :
  id, month_id, name, amount, recurring_id → SET NULL) ; colonne `lines.month_budget_id` (→ SET NULL, donc supprimer une
  enveloppe détache ses dépenses sans les perdre). Création via le schéma existant (ADDED_COLUMNS pour la colonne).
- **Création / synchro d'un mois** : les enveloppes sont créées depuis les modèles ; « synchroniser » ajoute celles qui
  manquent et met à jour le montant des existantes d'après le modèle.
- **Saisie** : `POST /months/:month/lines` accepte un `monthBudgetId` facultatif (doit appartenir au mois). `PATCH` de
  ligne permet de changer ou retirer le budget d'une dépense `extra`.
- **Totaux du mois** : une enveloppe compte pour max(enveloppe, dépensé). Les dépenses rattachées ne sont pas comptées
  une seconde fois. La part encore non dépensée de l'enveloppe compte comme « à payer » (réservée). La liste des mois
  (`MonthSummary`) et le calcul du front utilisent la même règle.
- **Création / synchro** : une charge marquée budget devient une enveloppe (et non une ligne à payer) ; basculer
  l'interrupteur sur une charge déjà recopiée dans un mois ne transforme pas rétroactivement les lignes existantes.
- **Front** : interrupteur dans le formulaire des charges (pastille « budget » dans la liste) ; section « Budgets » sur la page du mois
  (barre de progression, « il te reste X € » / « dépassé de X € ») ; menu « Budget » facultatif dans le formulaire
  d'ajout de dépense ; le nom du budget apparaît sur les dépenses rattachées.
- **Types partagés** : `Budget`, `MonthBudget` (avec `spent` calculé côté serveur), `Line.monthBudgetId`.

## Laissé au réalisateur
Libellés exacts, couleurs/icône de la section, emplacement précis du formulaire de modèle de budget.

## Révision (2026-12-03)
Première version : budgets comme entité séparée. Corrigée sur demande : le budget est une option d'une charge
récurrente (interrupteur), pour garder le calcul essence par km.
