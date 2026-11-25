import { DISCLAIMER } from '../../core/texts';

export function AboutPage() {
  return (
    <>
      <h1>Über das Vermieter-Toolkit</h1>
      <section className="card">
        <h2>Hinweis</h2>
        <p>{DISCLAIMER}</p>
      </section>
      <section className="card">
        <h2>Datenschutz</h2>
        <p>
          Das Programm läuft vollständig in Ihrem Browser. Ihre Daten und die Daten Ihrer Mieter
          werden nur auf diesem Gerät gespeichert und nicht an einen Server übertragen. Es gibt kein
          Benutzerkonto und keine Nutzungsstatistik.
        </p>
        <p>
          Legen Sie regelmäßig eine Datensicherung an: Wenn Sie die Browserdaten löschen, sind sonst
          auch Ihre Eingaben gelöscht.
        </p>
      </section>
    </>
  );
}
