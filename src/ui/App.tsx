import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './Layout';
import { AboutPage } from './pages/AboutPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { StartPage } from './pages/StartPage';
import { WizardPage } from './pages/WizardPage';

/**
 * Hash routing: works offline and from any static host (PWA, file server) without server rewrites.
 */
export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<StartPage />} />
          <Route path="objekte" element={<PlaceholderPage title="Objekte" />} />
          <Route path="abrechnung/neu" element={<WizardPage />} />
          <Route path="abrechnung/neu/:step" element={<WizardPage />} />
          <Route path="sicherung" element={<PlaceholderPage title="Datensicherung" />} />
          <Route path="ueber" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
