import { NavLink, Outlet } from 'react-router-dom';
import { DISCLAIMER } from '../core/texts';

const NAV = [
  { to: '/', label: 'Start', end: true },
  { to: '/objekte', label: 'Objekte', end: false },
  { to: '/abrechnung/neu', label: 'Neue Abrechnung', end: false },
  { to: '/sicherung', label: 'Datensicherung', end: false },
  { to: '/ueber', label: 'Über', end: false },
] as const;

export function Layout() {
  return (
    <>
      <a className="skip-link" href="#inhalt">
        Zum Inhalt springen
      </a>
      <header className="app-header">
        <div className="inner">
          <NavLink to="/" className="app-title">
            Vermieter-Toolkit
          </NavLink>
          <nav className="app-nav" aria-label="Hauptnavigation">
            <ul>
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main id="inhalt" className="app-main" tabIndex={-1}>
        <p className="dev-banner" role="note">
          In Entwicklung: Die Rechenregeln sind noch nicht rechtlich geprüft („Regel noch nicht
          geprüft“).
        </p>
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="inner">
          <p>{DISCLAIMER}</p>
        </div>
      </footer>
    </>
  );
}
