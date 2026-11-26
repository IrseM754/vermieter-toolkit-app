# HUMAN_QUEUE — questions and verifications for Wakom

Answer under "Answer:", then change `[open]` to `[answered]`. Claude picks it up next session.
Format and rules: see CLAUDE.md §8.

### #1 [open] Confirm legal rules LR-01 … LR-13  (setup) — statute evidence added 2026-11-25, see LEGAL_RULES.md
Context: docs/LEGAL_RULES.md was written from general knowledge and is marked VERIFY.
Question / what I need: Check each rule (ideally against gesetze-im-internet.de or a Haus & Grund /
Mieterverein source) and set status to OK, or write corrections.
My default if you don't answer: keep building, show "Regel noch nicht geprüft" in the UI.
Answer:

### #2 [open] LR-01 Nr. 15: cable TV / Breitband no longer allocatable since 01.07.2024  (kickoff, 2026-11-25)
Context: The current § 2 Nr. 15 BetrKV (read on gesetze-im-internet.de, evidence in LEGAL_RULES.md)
limits Nr. 15 a/b to Betriebsstrom and checks; cable fees and Breitband-Grundgebühren only until
30.06.2024; a/b not applicable at all to installations built from 01.12.2021; new Nr. 15 c (Glasfaser
+ Bereitstellungsentgelt § 72 TKG, plus § 556 Abs. 3a BGB).
Question / what I need: Confirm I should split category 15 into 15a/15b/15c in the app, show an error
("seit 01.07.2024 nicht mehr umlagefähig") for cable/Grundgebühr items in periods after 30.06.2024,
and treat 15c (Glasfaser-Bereitstellungsentgelt) as "warn and ask, out of MVP scope"?
My default if you don't answer: category 15 stays one entry with a strong warning (as LR-01 says
today); no automatic error.
Answer:

### #3 [open] LR-07: add the 3 % reduction right of § 12 Abs. 1 Satz 2–3 HeizkostenV?  (kickoff, 2026-11-25)
Context: § 12 HeizkostenV now also gives tenants a 3 % reduction if meters are not remotely readable
contrary to § 5 Abs. 2/3, or if the § 6a consumption information is missing. LR-07 only mentions 15 %.
Also: for hot water (§ 8) the remainder is by Wohn-/Nutzfläche only (no umbauter Raum).
Question / what I need: Should LR-07 be extended (info text only, no calculation), and is "info only"
the right level for the MVP?
My default if you don't answer: show an info text mentioning both 15 % and 3 %, no calculation.
Answer:

### #4 [open] Decisions I made in the kickoff without you  (kickoff, 2026-11-25)
Context: The kickoff prompt asks for up to 5 questions while you're present; you were asleep, so I
used defaults. Please check, reply only where you disagree:
1. The project was built in this Claude session's folder, not in Documents\vermieter-toolkit (the
   folder trust prompt for Documents was declined). The Documents copy is the untouched kit.
2. `npm run check` also runs `prettier --check` (formatting), not only typecheck+lint+tests.
3. LR-02: I treat > 12 months as error and < 12 months as info (statute only says "jährlich").
4. Money: branded `Cents` type over JS `number` (safe integers up to ~90 trillion euro), fractions
   as bigint numerator/denominator during allocation.
5. T-03 (headless run test) needs you at the keyboard; left open.
My default if you don't answer: keep these.
Answer:

### #5 [open] New rule LR-14: how to count "12 months" and "Ablauf des zwölften Monats"  (task T-11, 2026-11-25)
Context: The date utilities need a precise rule for (a) when a billing period is "longer than 12
months" (LR-02) and (b) when the deadline "Ablauf des zwölften Monats nach Ende des
Abrechnungszeitraums" ends (LR-03, LR-13). I added LR-14 (§§ 187, 188 BGB) as VERIFY.
Question / what I need: Confirm (a) 01.01.–31.12. and 29.02.2024–28.02.2025 are exactly 12 months;
(b) for a period ending 15.07.2025, is the deadline 15.07.2026 (what I now implement) or 31.07.2026
(end of the 12th month after the month of the period end)?
My default if you don't answer: the EARLIER date 15.07.2026 (changed in T-22.6 after the review — the
safe choice while unconfirmed). For the common 31.12. period end both readings give 31.12. of the
following year, so the difference only matters for mid-month period ends.
Answer:

### #6 [open] New rule LR-15: deduct scheduled ("Soll") or received ("Ist") advance payments?  (task T-18, 2026-11-25)
Context: The statement must subtract the tenant's advance payments. I implemented: scheduled amounts
by month, partial months pro rata by days (e.g. move-in on 16.03. → 16/31 of the March advance), with
an optional field "tatsächlich gezahlte Vorauszahlungen" per tenant and statement that overrides the computed sum.
I know there is case law on Soll vs. Ist (esp. with arrears) but did not verify it.
Question / what I need: (1) Is "Soll by default, Ist as override" right? (2) Pro rata by days for
partial months OK, or should a partial month count fully / as agreed in the lease?
My default if you don't answer: as implemented, shown with "Regel noch nicht geprüft".
Answer:

### #7 [open] Please hand-check the most important golden cases  (task T-21, 2026-11-25)
Context: tests/golden/*.json hold 10 cases; expected values come from a separate, naive reference
implementation (tests/reference, day-by-day, no shared code with src/core), and core matches all of
them. I also checked cases 04, 09 and 10 by hand myself (pro-rata days, vacancy, leap year,
mid-month advance change) — all matched. `verifiedByHuman` stays false until you set it.
Question / what I need: Please check by hand (calculator is enough) at least:
- 04-vacancy-month: tenant "a" Versicherung = 130000 × (5000 × 59) / (13000 × 365) = 80,82 €
- 08-heating-from-provider: water by consumption and the provider amounts
- 09-advance-change-mid-year: advances 1.917,74 € (Oct: 14 days at 165 € + 17 days at 170 € / 31)
If they are right, set "verifiedByHuman": true in those JSON files.
My default if you don't answer: keep building on them; they stay marked unverified.
Answer:

### #8 [open] Late statements: flag instead of cap; unfinished periods blocked  (task T-22.14, 2026-11-25)
Context: After the LR-03 deadline, § 556 Abs. 3 BGB excludes a Nachforderung "es sei denn, der
Vermieter hat die verspätete Geltendmachung nicht zu vertreten". The app cannot judge fault.
Implemented: each tenancy with a Nachzahlung gets a warning (deadline.nachzahlungExcluded) showing
the amount; the number on the statement is NOT reduced automatically. A statement whose period has
not ended yet (today <= period end) is now an error and cannot be finalised.
Question / what I need: Is "warn, don't cap" the behaviour you want? Alternative: a checkbox
"Verspätung nicht zu vertreten" that the landlord must tick, otherwise the Nachzahlung is set to 0
on the PDF while a Guthaben stays.
My default if you don't answer: keep the warning; add the checkbox variant as an option in Phase 3
(the finalise dialog must confirm all warnings anyway).
Answer:

### #9 [open] .claude/settings.json allows "Task", current Claude Code calls it "Agent"  (2026-11-25)
Context: The kit's .claude/settings.json allow-list contains "Task". In current Claude Code the
subagent tool is named "Agent", so the phase-review subagent (CLAUDE.md §9) may trigger a
permission prompt during an unattended night run. I did not change permissions (CLAUDE.md §7).
Question / what I need: Please add "Agent" to the allow-list yourself if you want unattended
phase reviews.
My default if you don't answer: leave settings unchanged; an overnight run may stall at the prompt.
Answer:

### #10 [open] MEA sum mismatch: warning or error?  (task T-22.15, 2026-11-25)
Context: When a cost item uses the MEA key and the units entered do not add up to the total MEA of
the building, the app warns (property.meaSumMismatch). If the amount entered is the whole
building's cost, the recorded units pay for the missing ones (too much for tenants). If the amount
is already the owner's share from the WEG Hausgeldabrechnung, distributing it over the recorded
units is right.
Question / what I need: Which way will landlords usually enter WEG costs? Should the app ask
"Gesamtkosten des Hauses oder Ihr Anteil laut Hausgeldabrechnung?" per item?
My default if you don't answer: keep it a warning; plan that question for the Phase 3 cost form.
Answer:

### #11 [open] Invoices spanning two billing periods: Leistungs- or Abflussprinzip?  (task T-22.13b, 2026-11-25)
Context: Review finding 13 asks for invoices whose period differs from the billing period (e.g.
insurance 01.04.–31.03.). I added LR-16 as VERIFY. From memory (not verified, I could not fetch
court decisions): landlords may choose Leistungs- or Abflussprinzip for most costs
(BGH VIII ZR 49/07), but heating/hot water must follow the Leistungsprinzip (BGH VIII ZR 156/11).
Question / what I need: Please confirm or correct LR-16. Which principle should the app offer by
default for non-heating costs?
My default if you don't answer: T-22.13b stays blocked; amounts are entered as the share for the
billing period, as now.
Answer:

### #12 [open] .claude/settings.json is missing in the new project folder  (2026-11-25)
Context: When the session moved to Documents\vermieter-toolkit-app, the app copied the files but
deliberately skipped .claude/ (permission settings). I restored the git history (.git) myself and
reinstalled node_modules, but I did not restore .claude/settings.json, because that changes what
Claude may do without asking. git status therefore shows it as deleted; I never commit that deletion.
Question / what I need: Restore it yourself if you want it (git checkout -- .claude/settings.json),
ideally adding "Agent" next to "Task" (see #9).
My default if you don't answer: leave it missing and keep excluding it from commits.
Answer:

### #13 [open] Please read the help texts per cost category  (task T-43b, 2026-11-26)
Context: The "Kosten erfassen" form shows a short German help text for each cost type
(src/core/legal/categoryHelp.ts). I paraphrased them from § 2 Nr. 1–17 BetrKV as published on
gesetze-im-internet.de, without examples from case law. For Nr. 15 (Kabel/Antenne) the text only
says the allocation is "nur noch eingeschränkt möglich" and points to the hints on the Prüfung step.
Question / what I need: Are the texts understandable for a non-technical landlord, and is anything
misleading? Would you like everyday examples (e.g. Rauchwarnmelder for Nr. 17)? I left those out
because I could only quote them from memory.
My default if you don't answer: keep the statute-only paraphrases.
Answer:

### #14 [open] § 35a EStG: do meter reading / billing services count?  (task T-49.10, 2026-11-26)
Context: The Phase 3 review noted that the heating form's § 35a hint said "z. B. Wartung, Ablesung
(Lohnanteil)". LR-09 names no reading or billing services, and the reviewer recalls (unverified)
that the tax authorities do not accept Ablese- und Abrechnungsdienste. I cannot verify tax guidance.
Question / what I need: Should the app mention any examples for heating at all? Which ones are safe?
My default if you don't answer: the hint names no examples beyond those in LR-09 ("Ablesung" removed).
Answer:


### #15 [open] Please look at one generated PDF  (task T-50b, 2026-11-26)
Context: Step 8 "PDF erzeugen" now creates one PDF per tenant in the browser (pdfmake, fonts bundled,
nothing uploaded). Drafts carry an "ENTWURF" watermark; the disclaimer is in every page footer.
Question / what I need: Load the demo (Start → "Beispieldaten laden"), go to step 8, download one PDF
and check layout and wording as a landlord and as a tenant would read it. Is the cost table
(Kostenart · Gesamtkosten · Verteilung und Rechenweg · Ihr Anteil) understandable?
My default if you don't answer: keep the current layout; polish in T-53 (accessibility pass).
Answer:

### #16 [open] Print one PDF and put it in a window envelope  (task T-54.19, 2026-11-26)
Context: The letter now follows DIN 5008 form B (address field 45 mm from the top, return address
line at 58 mm, recipient from 62.7 mm, text 25 mm from the left, fold marks at 105/210 mm, punch
mark at 148.5 mm). I took these measurements from the standard as I know it, not from a source I
could check here, and could only check positions on screen.
Question / what I need: Print one demo PDF at 100 % (no "fit to page"), fold it at the marks and
put it in a DL window envelope (left window). Are sender line and address fully visible?
My default if you don't answer: keep these positions.
Answer:
