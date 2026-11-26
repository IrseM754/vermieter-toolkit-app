/**
 * Short German help texts per cost category for the "Kosten erfassen" step (T-43b).
 *
 * LR-01: paraphrased from § 2 Nr. 1–17 BetrKV (statute text read on gesetze-im-internet.de,
 * 2026-11-25). LR-05: § 1 Abs. 2 BetrKV for the non-allocatable categories. These are orientation
 * aids for the user, not legal advice; they add no thresholds or deadlines of their own.
 */
import type { BetrKvCategoryKey, NonAllocatableCategoryKey } from './constants';

export const CATEGORY_HELP: Readonly<
  Record<BetrKvCategoryKey | NonAllocatableCategoryKey, string>
> = {
  grundsteuer: 'Laufende öffentliche Lasten des Grundstücks, vor allem die Grundsteuer.',
  wasserversorgung:
    'Wasserverbrauch, Grundgebühren, Miete und Eichung der Wasserzähler, Kosten der Ablesung und Aufteilung, Wartung von Wassermengenreglern sowie einer hauseigenen Wasserversorgungs- oder Aufbereitungsanlage.',
  entwaesserung:
    'Gebühren für die Haus- und Grundstücksentwässerung (Abwasser), Kosten einer nicht öffentlichen Entwässerungsanlage und einer Entwässerungspumpe.',
  heizung:
    'Zentrale Heizung: Brennstoff und Lieferung, Betriebsstrom, Bedienung, Wartung und Prüfung, Reinigung der Anlage, Immissionsschutz-Messungen, Miete und Eichung der Verbrauchserfasser, Kosten der Abrechnung. Auch Fernwärme/Wärmelieferung und Etagenheizungen.',
  warmwasser:
    'Zentrale Warmwasserversorgung (Wasser und Wärme dafür), gewerbliche Warmwasserlieferung sowie Reinigung und Wartung von Warmwassergeräten.',
  heizung_warmwasser_verbunden:
    'Heizung und Warmwasser aus einer gemeinsamen Anlage, wenn die Kosten nicht getrennt ausgewiesen sind.',
  aufzug:
    'Personen- oder Lastenaufzug: Betriebsstrom, Beaufsichtigung, Bedienung, Überwachung, Pflege, regelmäßige Prüfung, Reinigung.',
  strassenreinigung_muell:
    'Gebühren für Straßenreinigung und Müllabfuhr sowie Betrieb von Müllkompressoren, Müllschluckern, Müllabsauganlagen und Systemen zur Müllmengenerfassung.',
  gebaeudereinigung:
    'Reinigung gemeinsam genutzter Gebäudeteile wie Zugänge, Flure, Treppen, Keller, Bodenräume, Waschküchen und Fahrkorb des Aufzugs sowie Ungezieferbekämpfung.',
  gartenpflege:
    'Pflege gärtnerisch angelegter Flächen einschließlich Erneuerung von Pflanzen und Gehölzen, Pflege von Spielplätzen (auch neuer Sand) sowie von Plätzen, Zugängen und Zufahrten, die nicht öffentlich sind.',
  beleuchtung:
    'Strom für die Außenbeleuchtung und die Beleuchtung gemeinsam genutzter Gebäudeteile (Zugänge, Flure, Treppen, Keller, Waschküchen).',
  schornsteinreinigung:
    'Kehrgebühren des Schornsteinfegers, soweit sie nicht schon bei den Heizkosten enthalten sind.',
  versicherung:
    'Gebäudeversicherungen gegen Feuer, Sturm, Wasser und weitere Elementarschäden, Glasversicherung, Haftpflichtversicherung für Gebäude, Öltank und Aufzug.',
  hauswart:
    'Vergütung, Sozialbeiträge und geldwerte Leistungen für den Hauswart. Nicht dazu gehören Reparaturen, Instandhaltung, Schönheitsreparaturen und Hausverwaltung, und keine Arbeiten, die schon unter einer anderen Kostenart abgerechnet werden (z. B. Reinigung, Gartenpflege).',
  antenne_breitband:
    'Gemeinschafts-Antenne, Breitband-Verteilanlage (Kabel) oder Glasfaser: vor allem Betriebsstrom und Prüfung. Die Umlage von Kabel-TV-Entgelten ist nur noch eingeschränkt möglich. Bitte die Hinweise bei der Prüfung beachten.',
  waeschepflege:
    'Gemeinschaftliche Waschmaschinen und Trockner: Betriebsstrom, Überwachung, Pflege, Reinigung, Prüfung und Wasser, soweit nicht schon bei der Wasserversorgung erfasst.',
  sonstige:
    'Andere Betriebskosten, die keiner der Nummern 1 bis 16 zugeordnet werden können. Nur umlegbar, wenn sie im Mietvertrag ausdrücklich genannt sind.',
  verwaltung:
    'Keine Betriebskosten: Kosten der Verwaltung, z. B. Verwaltergebühr oder Kontoführung. Werden erfasst, damit sie erkannt und nicht umgelegt werden.',
  instandhaltung:
    'Keine Betriebskosten: Reparaturen, Instandhaltung, Instandsetzung und Erhaltungsrücklage. Werden erfasst, damit sie erkannt und nicht umgelegt werden.',
};
