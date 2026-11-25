# SPEC — Vermieter-Toolkit (working title)

## 1. Problem

Small private landlords in Germany must send each tenant a yearly Betriebskostenabrechnung within
12 months after the billing period ends, otherwise they lose the right to claim back extra costs.
Most of them use self-made Excel files, expensive software built for professional property managers,
or pay someone. Typical errors: wrong distribution keys, non-allocatable costs included (management fees,
repair costs, reserves), vacancy costs passed on to tenants, wrong pro-rata after tenant change, missing
formal elements, missed deadline.

Special pain points we target:
- **Owners of rented condos (vermietete Eigentumswohnung in a WEG)**: they receive a
  Hausgeldabrechnung from the Verwalter and must turn it into a tenant-facing Betriebskostenabrechnung,
  separating allocatable from non-allocatable items.
- **WG main tenants / landlords renting furnished rooms**: room-based splits, people-based keys,
  frequent tenant changes.

## 2. Target users

Private landlords with 1–10 units, not tax or legal experts, German-speaking, privacy-conscious.
Secondary: WG main tenants splitting costs with flatmates.

## 3. Product principles

1. **Correctness first, visibly.** Every number on the final document can be traced: the UI shows how
   each tenant's share was calculated ("Rechenweg anzeigen").
2. **Local-first.** Runs entirely in the browser (installable PWA). Data in IndexedDB. Export/import
   of a full backup as a JSON file. No account, no server.
3. **Guided, not a spreadsheet.** A step-by-step wizard with plain-German explanations and warnings.
4. **Honest about limits.** No legal advice. Clear disclaimer. Warns instead of guessing.

## 4. Scope

### MVP (Phases 1–4)
- Property model: Objekt (building) → Einheiten (units/rooms) with Wohnfläche, MEA, number of persons
  over time, vacancy periods.
- Tenancies: tenant, unit, start/end date, monthly advance payments (Vorauszahlungen) with change
  history, actual payments received.
- Cost entry for a billing period: cost items mapped to the BetrKV categories (LR-01), each with
  amount, period covered, distribution key, and an "umlagefähig?" check with explanation.
- Distribution keys: Wohnfläche, Personen (person-days), Einheiten, MEA, direct consumption share,
  direct assignment (100 % to one unit), custom ratio.
- Heating & hot water: **import of the result from the meter-reading service provider** (ista, Techem,
  Brunata, etc.) as a per-unit amount (MVP does not calculate HeizkostenV splits from raw meter
  readings). Optional manual entry.
- Pro-rata by days for tenant changes and vacancy; vacancy shares are borne by the landlord.
- Calculation: per tenancy → share per cost item, total, minus advance payments → Nachzahlung /
  Guthaben.
- Validation and warnings: deadline (LR-03), period length (LR-02), non-allocatable items (LR-05),
  shares not summing, missing data, unusual values (e.g. cost item more than doubled vs. last year).
- PDF output per tenant meeting the formal minimum content (LR-04), plus a cover letter template.
- Optional section: amounts for household-related services/craftsman work for the tenant's tax return
  (LR-09).
- Backup export/import (JSON), sample-data demo mode.

### Phase 5+ (after MVP)
- WEG mode: enter/import a Hausgeldabrechnung line by line, classify allocatable vs. not, carry the
  allocatable part into the Betriebskostenabrechnung with the WEG's keys or re-keyed to the tenant.
- CO₂ cost split between landlord and tenant (LR-08), using the figures from the fuel invoice.
- Kautionsverwaltung: deposit amount check (LR-10), instalments, interest, return/settlement.
- Mietkonto: rent ledger, arrears overview, yearly summary.
- Next year's advance-payment recommendation based on this year's result.
- Document templates: Mieterhöhung wegen Betriebskosten-Anpassung (advance adjustment), receipts.
- CSV import of bank transactions (manual mapping) for payments received.

### Explicitly out of scope
- Any server, account system, cloud sync, payments, licensing (Wakom will decide monetisation later).
- Tax returns (Anlage V), Mietspiegel/rent increase law, commercial tenancies.

## 5. UX outline

Start screen → "Neue Abrechnung" wizard:
1. Objekt & Einheiten (reuse from last year)
2. Mietverhältnisse im Zeitraum
3. Kosten erfassen (category picker with help texts; per item: amount, key, umlagefähig check)
4. Heizkosten (import from provider statement or manual)
5. Vorauszahlungen & Zahlungen
6. Prüfung (all warnings, unresolved = cannot finalise without explicit confirmation)
7. Ergebnis per Mieter with "Rechenweg anzeigen"
8. PDF erzeugen

Design: clean, calm, large readable type, works on a laptop; mobile usable but not primary.
Accessibility: keyboard navigable, proper labels.

## 6. Disclaimer (on every PDF footer and in the app's About page)

"Erstellt mit Vermieter-Toolkit. Dieses Werkzeug ersetzt keine Rechtsberatung. Bitte prüfen Sie die
Abrechnung vor dem Versand."

## 7. Tech stack (decided — don't relitigate)

- TypeScript (strict), Vite, React, React Router
- Dexie (IndexedDB) for storage
- PDF: `pdfmake` (or `@react-pdf/renderer` if pdfmake proves unsuitable; log the decision)
- Validation: zod for imported/stored data
- Tests: Vitest (unit), fast-check (property-based), Playwright (e2e, Phase 3+)
- ESLint + Prettier; `npm run check` runs typecheck + lint + tests
- PWA via `vite-plugin-pwa`
- Node LTS, npm (no pnpm/yarn), Windows-compatible scripts (no bash-only syntax in package.json)

## 8. Success criteria for MVP

- A landlord with 3 units, one tenant change and one vacancy month can produce correct PDFs for all
  tenants in under 30 minutes using only the app.
- All golden cases pass; core coverage ≥ 95 %; all property invariants hold.
- Wakom has confirmed (status `OK`) every legal rule used by the MVP.
