/** Steps of the "Neue Abrechnung" wizard (SPEC §5). Order matters; slugs are used in URLs. */
export const WIZARD_STEPS = [
  { slug: 'objekt', title: 'Objekt & Einheiten' },
  { slug: 'mietverhaeltnisse', title: 'Mietverhältnisse im Zeitraum' },
  { slug: 'kosten', title: 'Kosten erfassen' },
  { slug: 'heizkosten', title: 'Heizkosten' },
  { slug: 'vorauszahlungen', title: 'Vorauszahlungen & Zahlungen' },
  { slug: 'pruefung', title: 'Prüfung' },
  { slug: 'ergebnis', title: 'Ergebnis' },
  { slug: 'pdf', title: 'PDF erzeugen' },
] as const;

export type WizardStep = (typeof WIZARD_STEPS)[number];

export function stepIndex(slug: string | undefined): number {
  return WIZARD_STEPS.findIndex((s) => s.slug === slug);
}
