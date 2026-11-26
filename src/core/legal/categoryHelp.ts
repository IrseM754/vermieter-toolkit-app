/**
 * Short German help texts per cost category for the "Kosten erfassen" step (T-43b).
 *
 * LR-01: paraphrased from § 2 Nr. 1–17 BetrKV (statute text read on gesetze-im-internet.de,
 * 2026-11-25; Nr. 6 and Nr. 15 re-read 2026-11-26 for T-49.16). LR-05: § 1 Abs. 2 BetrKV for the non-allocatable categories. These are orientation
 * aids for the user, not legal advice. The Nr. 15 dates come from constants.ts (LR-01);
 * no other thresholds or deadlines are added.
 */
import { formatGermanDate, isoDate } from '../dates';
import {
  NR15_AB_NOT_FOR_INSTALLATIONS_FROM,
  NR15_CABLE_FEES_ALLOCATABLE_UNTIL,
  type BetrKvCategoryKey,
  type NonAllocatableCategoryKey,
} from './constants';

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
    'Heizung und Warmwasser aus einer verbundenen Anlage: zentrale Anlage, gewerbliche Wärmelieferung oder verbundene Etagenheizung. Umfasst die bei Heizung (Nr. 4) und Wasser (Nr. 2) genannten Kosten, soweit sie dort nicht schon erfasst sind.',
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
  antenne_breitband: `Gemeinschafts-Antenne (Betriebsstrom, regelmäßige Prüfung und Einstellung), Breitband-Verteilanlage (Betriebsstrom) oder Glasfaser-Hausnetz mit freier Anbieterwahl (Betriebsstrom, Bereitstellungsentgelt). Nutzungsentgelte, Urheberrechtsgebühren und laufende Kabel-Grundgebühren waren nur bis ${formatGermanDate(isoDate(NR15_CABLE_FEES_ALLOCATABLE_UNTIL))} umlegbar. Für Antennen- und Breitbandanlagen, die ab ${formatGermanDate(isoDate(NR15_AB_NOT_FOR_INSTALLATIONS_FROM))} errichtet wurden, gilt diese Nummer nicht.`,
  waeschepflege:
    'Gemeinschaftliche Waschmaschinen und Trockner: Betriebsstrom, Überwachung, Pflege, Reinigung, Prüfung und Wasser, soweit nicht schon bei der Wasserversorgung erfasst.',
  sonstige:
    'Andere Betriebskosten, die keiner der Nummern 1 bis 16 zugeordnet werden können. Nur umlegbar, wenn sie im Mietvertrag ausdrücklich genannt sind.',
  verwaltung:
    'Keine Betriebskosten: Kosten der Verwaltung, z. B. Verwaltergebühr oder Kontoführung. Werden erfasst, damit sie erkannt und nicht umgelegt werden.',
  instandhaltung:
    'Keine Betriebskosten: Reparaturen, Instandhaltung, Instandsetzung und Erhaltungsrücklage. Werden erfasst, damit sie erkannt und nicht umgelegt werden.',
};
