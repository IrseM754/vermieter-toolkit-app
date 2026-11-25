# LEGAL_RULES — the only allowed source of legal constants

Status: `VERIFY` = written from general knowledge, NOT yet confirmed by Wakom. `OK` = confirmed.
Only Wakom changes a status to `OK`. Claude may add evidence (statute quotes, § numbers from
gesetze-im-internet.de) and notes, and add new rules as `VERIFY`.

These are working notes for building software. They are not legal advice.

---

### LR-01 — Allocatable operating cost categories  [VERIFY]
Source: § 2 Betriebskostenverordnung (BetrKV), § 556 Abs. 1 BGB.
Allocatable only if agreed in the lease. Categories (§ 2 Nr. 1–17 BetrKV):
1 Grundsteuer · 2 Wasserversorgung · 3 Entwässerung · 4 Heizung · 5 Warmwasser ·
6 verbundene Heiz-/Warmwasseranlagen · 7 Aufzug · 8 Straßenreinigung und Müllbeseitigung ·
9 Gebäudereinigung und Ungezieferbekämpfung · 10 Gartenpflege · 11 Beleuchtung ·
12 Schornsteinreinigung · 13 Sach- und Haftpflichtversicherung · 14 Hauswart ·
15 Gemeinschafts-Antennenanlage / Breitbandnetz · 16 Einrichtungen für die Wäschepflege ·
17 Sonstige Betriebskosten (only if specifically named in the lease).
Note for Claude: No. 15 changed in recent years (end of the cable-TV "Nebenkostenprivileg",
transition period ended mid-2024; new rules for fibre). Treat No. 15 as "warn and ask user", and read
the current § 2 Nr. 15 BetrKV text on gesetze-im-internet.de; put findings here as a note.

### LR-02 — Billing period  [VERIFY]
Source: § 556 Abs. 3 BGB. Operating costs are settled yearly; the billing period must not exceed
12 months. Validation: error if period > 12 months.

### LR-03 — Deadline for the landlord  [VERIFY]
Source: § 556 Abs. 3 BGB. The statement must reach the tenant no later than the end of the 12th month
after the end of the billing period. After that, claims for additional payment are excluded unless
the landlord is not responsible for the delay. Credits (Guthaben) must still be paid out.
Validation: show the deadline prominently; warn from 2 months before; after the deadline, warn that a
Nachzahlung can probably no longer be claimed.

### LR-04 — Formal minimum content of the statement  [VERIFY]
Source: settled case law of the BGH on § 259 BGB / § 556 BGB. The statement must contain at least:
(a) the total costs per cost item, (b) the distribution key used and an explanation of it if needed,
(c) the calculation of the tenant's share, (d) deduction of the tenant's advance payments.
PDF generator must always include all four for every cost item.

### LR-05 — Non-allocatable costs  [VERIFY]
Source: § 1 Abs. 2 BetrKV. Not operating costs: administration costs (Verwaltungskosten, e.g.
WEG-Verwalter fee, bank charges, account fees) and maintenance/repair costs
(Instandhaltung/Instandsetzung), incl. the WEG maintenance reserve (Erhaltungsrücklage).
Validation: such items cannot be allocated; in WEG mode they are classified as "nicht umlagefähig".

### LR-06 — Default distribution key  [VERIFY]
Source: § 556a Abs. 1 BGB. If the parties have not agreed otherwise, operating costs are distributed
by living area (Wohnfläche); costs that depend on recorded consumption or causation are distributed
by that consumption/causation.
UI: default key = Wohnfläche, but the user must confirm the key agreed in the lease per cost item.

### LR-07 — Heating and hot water: consumption-based share  [VERIFY]
Source: §§ 7, 8 Heizkostenverordnung (HeizkostenV). At least 50 % and at most 70 % of heating and hot
water costs must be distributed by recorded consumption; the rest by area (or volume). In certain
buildings 70 % is mandatory (§ 7 Abs. 1 Satz 2). If costs are not distributed by consumption although
required, the tenant may reduce his share by 15 % (§ 12 HeizkostenV).
MVP: costs come from the service provider's result; app only validates that a consumption share in
the 50–70 % range was used (if the user enters the split) and informs about § 12.

### LR-08 — CO₂ cost split (Phase 5)  [VERIFY]
Source: Kohlendioxidkostenaufteilungsgesetz (CO2KostAufG), residential buildings, step model by
annual CO₂ emissions per m² living area (kg CO₂/m²/a). Working table, landlord share / tenant share:
< 12 → 0 / 100 · 12–<17 → 10 / 90 · 17–<22 → 20 / 80 · 22–<27 → 30 / 70 · 27–<32 → 40 / 60 ·
32–<37 → 50 / 50 · 37–<42 → 60 / 40 · 42–<47 → 70 / 30 · 47–<52 → 80 / 20 · ≥ 52 → 95 / 5.
Claude: verify every boundary and percentage against the statute text (Anlage to the law) before
implementing; record the § and Anlage reference here.

### LR-09 — Household-related services for the tenant's tax return  [VERIFY]
Source: § 35a EStG. Tenants may claim a tax reduction for their share of certain household-related
services and craftsman labour costs (e.g. cleaning, gardening, caretaker, chimney sweep labour) included
in operating costs. App: optional table listing such amounts per tenant; labour/travel costs only,
not material. App must not state tax amounts, only the allocable expense amounts.

### LR-10 — Rental deposit (Phase 5)  [VERIFY]
Source: § 551 BGB. Maximum: three times the monthly rent excluding operating costs (advance payments
not included). Tenant may pay in three equal monthly instalments, the first at the start of the
tenancy. Landlord must invest it separately from his own assets at a bank at the usual interest rate
for savings deposits with three months' notice (unless otherwise agreed); interest accrues to the
tenant and increases the deposit.

### LR-11 — Vacancy  [VERIFY]
Source: § 556a BGB principle / case law. Costs attributable to vacant units are borne by the landlord
and must not be shifted to the remaining tenants (for area-based keys). For person-based keys, a vacant
unit counts with 0 persons, which can shift costs — flag this to the user as a known trade-off.

### LR-12 — Tenant change during the period  [VERIFY]
Source: general principle (§ 556 BGB), HeizkostenV § 9b for heating. Non-consumption costs are split
by time (days). For heating costs on tenant change, the provider usually performs an interim reading;
if none, § 9b HeizkostenV rules apply (degree-day figures / time). MVP: day-based pro-rata for
non-heating costs; heating amounts come from the provider per tenant.

### LR-13 — Tenant objection period  [VERIFY]
Source: § 556 Abs. 3 BGB. The tenant must raise objections no later than the end of the 12th month
after receiving the statement. App: show this as information on the result screen (not on PDF unless
user wants it).
