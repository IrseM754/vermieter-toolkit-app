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

Evidence (Claude, 2026-11-25, gesetze-im-internet.de/betrkv/__2.html and /bgb/__556.html):
- § 2 BetrKV has no headings; each Nr. starts "die Kosten …". Nr. 1 is "die laufenden öffentlichen
  Lasten des Grundstücks (hierzu gehört namentlich die Grundsteuer)". The other short names above
  match the statute's wording. Nr. 4 has sub-items a–d (central heating, fuel supply, Wärmelieferung,
  Etagenheizung/Gaseinzelfeuerstätten), Nr. 5 has a–c.
- **Mismatch / refinement for Nr. 15** — the current text has three alternatives:
  a) Gemeinschafts-Antennenanlage: Betriebsstrom + regular checks/adjustment; the external
     Nutzungsentgelt and copyright fees for Kabelweitersendung only "bis zum 30. Juni 2024";
  b) private Verteilanlage connected to a Breitbandnetz: Betriebsstrom; the further costs and
     "die laufenden monatlichen Grundgebühren für Breitbandanschlüsse" only "bis zum 30. Juni 2024";
  c) building-internal Verteilanlage fully connected by Glasfaser to a very-high-capacity network
     (§ 3 Nr. 33 TKG), if the tenant can freely choose the provider: Betriebsstrom + a
     Bereitstellungsentgelt "gemäß § 72 Absatz 1 des Telekommunikationsgesetzes".
  Final sentence of § 2: "Für Anlagen, die ab dem 1. Dezember 2021 errichtet worden sind, ist Satz 1
  Nummer 15 Buchstabe a und b nicht anzuwenden."
  § 556 Abs. 3a BGB adds separate rules for the Glasfaserbereitstellungsentgelt (refers to § 72 Abs. 1
  and Abs. 2 Satz 4 TKG); not yet captured in a rule here.
  Consequence for the app: for billing periods after 30.06.2024, cable-TV fees / Breitband-
  Grundgebühren under Nr. 15 a/b are no longer allocatable; only Betriebsstrom and checks remain
  (and nothing under a/b for installations built from 01.12.2021). → HUMAN_QUEUE #2.

### LR-02 — Billing period  [VERIFY]
Source: § 556 Abs. 3 BGB. Operating costs are settled yearly; the billing period must not exceed
12 months. Validation: error if period > 12 months.

Evidence (Claude, 2026-11-25, /bgb/__556.html): § 556 Abs. 3 Satz 1: "Über die Vorauszahlungen für
Betriebskosten ist jährlich abzurechnen; dabei ist der Grundsatz der Wirtschaftlichkeit zu beachten."
Satz 4: "Der Vermieter ist zu Teilabrechnungen nicht verpflichtet."
Note: the statute says "jährlich"; the explicit "must not exceed 12 months" is an interpretation
(case law), not literal statute text. Shorter periods (e.g. first year, change of billing cycle) are
not forbidden by the text. Implementation: error if > 12 months, info if < 12 months.

### LR-03 — Deadline for the landlord  [VERIFY]
Source: § 556 Abs. 3 BGB. The statement must reach the tenant no later than the end of the 12th month
after the end of the billing period. After that, claims for additional payment are excluded unless
the landlord is not responsible for the delay. Credits (Guthaben) must still be paid out.
Validation: show the deadline prominently; warn from 2 months before; after the deadline, warn that a
Nachzahlung can probably no longer be claimed.

Evidence (Claude, 2026-11-25, /bgb/__556.html): § 556 Abs. 3 Satz 2–3: "Die Abrechnung ist dem Mieter
spätestens bis zum Ablauf des zwölften Monats nach Ende des Abrechnungszeitraums mitzuteilen. Nach
Ablauf dieser Frist ist die Geltendmachung einer Nachforderung durch den Vermieter ausgeschlossen, es
sei denn, der Vermieter hat die verspätete Geltendmachung nicht zu vertreten." Matches the entry.
"Credits must still be paid out" is not in the statute text (it follows from the exclusion applying
only to Nachforderungen). § 556 Abs. 5 BGB: deviations to the tenant's detriment are void.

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

Evidence (Claude, 2026-11-25, /betrkv/__1.html): § 1 Abs. 2 Nr. 1 defines Verwaltungskosten as "die
Kosten der zur Verwaltung des Gebäudes erforderlichen Arbeitskräfte und Einrichtungen, die Kosten der
Aufsicht, der Wert der vom Vermieter persönlich geleisteten Verwaltungsarbeit, die Kosten für die
gesetzlichen oder freiwilligen Prüfungen des Jahresabschlusses und die Kosten für die Geschäftsführung";
Nr. 2 defines Instandhaltungs- und Instandsetzungskosten (removing defects from wear, ageing, weather).
Note: the examples "bank charges, account fees" and "Erhaltungsrücklage" are not named in the text;
they are the usual interpretation of Nr. 1 / Nr. 2. Matches the entry otherwise.

### LR-06 — Default distribution key  [VERIFY]
Source: § 556a Abs. 1 BGB. If the parties have not agreed otherwise, operating costs are distributed
by living area (Wohnfläche); costs that depend on recorded consumption or causation are distributed
by that consumption/causation.
UI: default key = Wohnfläche, but the user must confirm the key agreed in the lease per cost item.

Evidence (Claude, 2026-11-25, /bgb/__556a.html): § 556a Abs. 1: "Haben die Vertragsparteien nichts
anderes vereinbart, sind die Betriebskosten vorbehaltlich anderweitiger Vorschriften nach dem Anteil
der Wohnfläche umzulegen. Betriebskosten, die von einem erfassten Verbrauch oder einer erfassten
Verursachung durch die Mieter abhängen, sind nach einem Maßstab umzulegen, der dem unterschiedlichen
Verbrauch oder der unterschiedlichen Verursachung Rechnung trägt." Matches the entry.

### LR-07 — Heating and hot water: consumption-based share  [VERIFY]
Source: §§ 7, 8 Heizkostenverordnung (HeizkostenV). At least 50 % and at most 70 % of heating and hot
water costs must be distributed by recorded consumption; the rest by area (or volume). In certain
buildings 70 % is mandatory (§ 7 Abs. 1 Satz 2). If costs are not distributed by consumption although
required, the tenant may reduce his share by 15 % (§ 12 HeizkostenV).
MVP: costs come from the service provider's result; app only validates that a consumption share in
the 50–70 % range was used (if the user enters the split) and informs about § 12.

Evidence (Claude, 2026-11-25, /heizkostenv/__7.html, __8.html, __12.html):
- § 7 Abs. 1 Satz 1: "mindestens 50 vom Hundert, höchstens 70 vom Hundert nach dem erfassten
  Wärmeverbrauch der Nutzer zu verteilen." Satz 2 (70 % mandatory): buildings that do not meet the
  Wärmeschutzverordnung of 16 August 1994, are heated by oil or gas, and whose exposed distribution
  pipes are mostly insulated. Satz 5: the rest "nach der Wohn- oder Nutzfläche oder nach dem umbauten
  Raum" (optionally of the heated rooms only).
- § 8 Abs. 1: hot water "mindestens 50 vom Hundert, höchstens 70 vom Hundert nach dem erfassten
  Warmwasserverbrauch, die übrigen Kosten nach der Wohn- oder Nutzfläche". Note: for hot water the
  statute names only Wohn-/Nutzfläche for the rest, not umbauter Raum — the entry's "(or volume)"
  applies to heating only.
- § 12 Abs. 1 Satz 1: 15 % reduction confirmed.
- **Missing from this entry:** § 12 Abs. 1 Satz 2–3: an additional 3 % reduction right if the owner
  has not installed remotely readable meters contrary to § 5 Abs. 2/3, or does not (fully) provide the
  information under § 6a. Satz 4: §§ 12 Abs. 1 Satz 1–3 do not apply between a WEG owner and the
  WEG community. → HUMAN_QUEUE #3.

### LR-08 — CO₂ cost split (Phase 5)  [VERIFY]
Source: Kohlendioxidkostenaufteilungsgesetz (CO2KostAufG), residential buildings, step model by
annual CO₂ emissions per m² living area (kg CO₂/m²/a). Working table, landlord share / tenant share:
< 12 → 0 / 100 · 12–<17 → 10 / 90 · 17–<22 → 20 / 80 · 22–<27 → 30 / 70 · 27–<32 → 40 / 60 ·
32–<37 → 50 / 50 · 37–<42 → 60 / 40 · 42–<47 → 70 / 30 · 47–<52 → 80 / 20 · ≥ 52 → 95 / 5.
Claude: verify every boundary and percentage against the statute text (Anlage to the law) before
implementing; record the § and Anlage reference here.

Evidence (Claude, 2026-11-25, /co2kostaufg/anlage.html): "Anlage (zu den §§ 5 bis 7)", BGBl. I 2022,
2159. Table "Kohlendioxidausstoß des vermieteten Gebäudes oder der Wohnung pro Quadratmeter Wohnfläche
und Jahr" with columns Anteil Mieter / Anteil Vermieter. All ten steps, boundaries ("weniger als" /
"bis < ") and percentages match the working table above exactly, including ≥ 52 → Vermieter 95 % /
Mieter 5 %. The operative wording of § 5 was not read yet (to do before T-61).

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

Evidence (Claude, 2026-11-25, /bgb/__551.html): Abs. 1 "höchstens das Dreifache der auf einen Monat
entfallenden Miete ohne die als Pauschale oder als Vorauszahlung ausgewiesenen Betriebskosten" — note:
Betriebskosten-Pauschalen are excluded too, not only advance payments. Abs. 2: three equal monthly
instalments, first "zu Beginn des Mietverhältnisses", the others with the immediately following rent
payments. Abs. 3: matches; additionally no interest obligation for Studenten-/Jugendwohnheime.
Abs. 4: deviations to the tenant's detriment are void.

### LR-11 — Vacancy  [VERIFY]
Source: § 556a BGB principle / case law. Costs attributable to vacant units are borne by the landlord
and must not be shifted to the remaining tenants (for area-based keys). For person-based keys, a vacant
unit counts with 0 persons, which can shift costs — flag this to the user as a known trade-off.

### LR-12 — Tenant change during the period  [VERIFY]
Source: general principle (§ 556 BGB), HeizkostenV § 9b for heating. Non-consumption costs are split
by time (days). For heating costs on tenant change, the provider usually performs an interim reading;
if none, § 9b HeizkostenV rules apply (degree-day figures / time). MVP: day-based pro-rata for
non-heating costs; heating amounts come from the provider per tenant.

Evidence (Claude, 2026-11-25, /heizkostenv/__9b.html): § 9b Abs. 1 requires a Zwischenablesung on
Nutzerwechsel. Abs. 2: consumption-based part by the interim reading; the remaining heating costs by
Gradtagszahlen or time, the remaining hot-water costs by time. Abs. 3: if no (usable) interim reading,
all costs by the Abs. 2 rules for the remaining costs. Abs. 4: contractual deviations remain
unaffected. Matches the entry. Note: the "time = days" granularity for non-heating costs is not
statute text (general practice).

### LR-13 — Tenant objection period  [VERIFY]
Source: § 556 Abs. 3 BGB. The tenant must raise objections no later than the end of the 12th month
after receiving the statement. App: show this as information on the result screen (not on PDF unless
user wants it).

Evidence (Claude, 2026-11-25, /bgb/__556.html): § 556 Abs. 3 Satz 5–6: "Einwendungen gegen die
Abrechnung hat der Mieter dem Vermieter spätestens bis zum Ablauf des zwölften Monats nach Zugang der
Abrechnung mitzuteilen. Nach Ablauf dieser Frist kann der Mieter Einwendungen nicht mehr geltend
machen, es sei denn, der Mieter hat die verspätete Geltendmachung nicht zu vertreten." Matches.

Not checked against statute text tonight: LR-04 (case law, no single statute), LR-09 (§ 35a EStG),
LR-11 (case law).

### LR-14 — Counting periods of months  [VERIFY]
Source: §§ 187 Abs. 2, 188 Abs. 2 and 3 BGB (added by Claude, 2026-11-25; statute text not yet
fetched). A period of months that begins at the start of a day ends at the end of the day before the
day in the final month that corresponds by number to the start day; if that day does not exist in the
final month, the period ends on the last day of that month.
Used for: LR-02 ("billing period must not exceed 12 months"): 2025-01-01 → 2025-12-31,
2025-07-15 → 2026-07-14, 2024-02-29 → 2025-02-28 count as exactly 12 months.
LR-03 / LR-13 use "Ablauf des zwölften Monats nach …": implemented (since T-22.6, after the Phase 1
review) as a 12-month period starting the day after the reference date — the EARLIER, safer reading:
period end 31.12.2025 → deadline 31.12.2026; period end 15.07.2025 → 15.07.2026 (the other reading
would give 31.07.2026). → HUMAN_QUEUE #5.

### LR-15 — Which advance payments are deducted  [VERIFY]
Source: § 556 Abs. 3 BGB ("Über die Vorauszahlungen … ist jährlich abzurechnen"); details are case
law that Claude has NOT verified (added by Claude, 2026-11-25).
Implementation default (T-18): the statement deducts the scheduled advances ("Soll") for the tenancy's
days in the billing period — whole months at the agreed monthly amount, partial months (tenancy start/
end or level change mid-month) pro rata by days, each month rounded to whole cents. The user can enter
the advances actually received ("Ist") per tenancy in each statement, which then replaces the scheduled amount.
Open question: whether a statement must deduct Soll or Ist advances, especially when the tenant is in
arrears, and whether partial months are pro rata or per lease. → HUMAN_QUEUE #6.

### LR-16 — Costs whose invoice period differs from the billing period  [VERIFY]
Source: no statute text found; case law, NOT yet confirmed (Claude could not fetch court decisions).
Claude's understanding, to be checked by Wakom: for most operating costs the landlord may choose
either the Leistungsprinzip (costs for the services within the billing period, invoices spanning
two periods split by days) or the Abflussprinzip (costs paid within the billing period), reportedly
BGH, Urteil vom 20.02.2008 – VIII ZR 49/07. For heating and hot water the HeizkostenV reportedly
requires the Leistungsprinzip (reportedly BGH, Urteil vom 01.02.2012 – VIII ZR 156/11).
App (planned, T-22.13b): optional invoice period per cost item; with the Leistungsprinzip the
amount for the billing period = invoice amount × overlap days / invoice days, rounded once.
Open question → HUMAN_QUEUE #11.
