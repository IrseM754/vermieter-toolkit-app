import { Link } from 'react-router-dom';
import { RULE_IDS, unverifiedRules } from '../../core/legal/constants';
import { DISCLAIMER } from '../../core/texts';

/** Open-source packages shipped with the app, with their licence (T-52a). */
const SOFTWARE: readonly { name: string; licence: string }[] = [
  { name: 'React, React DOM', licence: 'MIT' },
  { name: 'React Router', licence: 'MIT' },
  { name: 'Dexie (Speicher im Browser)', licence: 'Apache-2.0' },
  { name: 'zod (Prüfung gespeicherter Daten)', licence: 'MIT' },
  { name: 'pdfmake, PDFKit (PDF-Erstellung)', licence: 'MIT' },
  { name: 'Workbox (Offline-Betrieb)', licence: 'MIT' },
  { name: 'Schriftart Roboto (in den PDFs, mitgeliefert mit pdfmake)', licence: 'SIL OFL 1.1' },
];

export function AboutPage() {
  const open = unverifiedRules(RULE_IDS);
  return (
    <>
      <h1>Über das Vermieter-Toolkit</h1>
      <section className="card" aria-labelledby="about-note">
        <h2 id="about-note">Hinweis</h2>
        <p>{DISCLAIMER}</p>
        {open.length > 0 && (
          <p className="dev-warning">
            <strong>Entwicklungsstand:</strong> {open.length} von {RULE_IDS.length} Rechenregeln
            sind noch nicht rechtlich bestätigt ({open.join(', ')}). Ergebnisse, die auf diesen
            Regeln beruhen, sind in der Anwendung mit „Regel noch nicht geprüft“ markiert.
          </p>
        )}
      </section>
      <section className="card" aria-labelledby="about-privacy">
        <h2 id="about-privacy">Datenschutz</h2>
        <p>
          Das Programm läuft vollständig in Ihrem Browser. Ihre Daten und die Daten Ihrer Mieter
          werden nur auf diesem Gerät gespeichert und nicht an einen Server übertragen. Es gibt kein
          Benutzerkonto und keine Nutzungsstatistik. Auch die PDFs werden in Ihrem Browser erstellt.
        </p>
        <p>
          Legen Sie regelmäßig eine <Link to="/sicherung">Datensicherung</Link> an: Wenn Sie die
          Browserdaten löschen, sind sonst auch Ihre Eingaben gelöscht.
        </p>
      </section>
      <section className="card" aria-labelledby="about-software">
        <h2 id="about-software">Verwendete freie Software</h2>
        <ul>
          {SOFTWARE.map((s) => (
            <li key={s.name}>
              {s.name} – Lizenz {s.licence}
            </li>
          ))}
        </ul>
        <p>
          Die vollständigen Lizenztexte aller enthaltenen Pakete stehen in der Datei{' '}
          <a href={`${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`}>THIRD_PARTY_NOTICES.txt</a>
          .
        </p>
      </section>
    </>
  );
}
