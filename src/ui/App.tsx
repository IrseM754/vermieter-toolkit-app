import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './Layout';
import { AboutPage } from './pages/AboutPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { PropertyEditPage } from './pages/PropertyEditPage';
import { RepositoryProvider } from './repository';
import { StartPage } from './pages/StartPage';
import { TenanciesPage } from './pages/TenanciesPage';
import { TenancyEditPage } from './pages/TenancyEditPage';
import { WizardPage } from './pages/WizardPage';

/**
 * Hash routing: works offline and from any static host (PWA, file server) without server rewrites.
 */
export function App() {
  return (
    <RepositoryProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<StartPage />} />
            <Route path="objekte" element={<PropertiesPage />} />
            <Route path="objekte/neu" element={<PropertyEditPage />} />
            <Route path="objekte/:propertyId" element={<PropertyEditPage />} />
            <Route path="objekte/:propertyId/mietverhaeltnisse" element={<TenanciesPage />} />
            <Route path="objekte/:propertyId/mietverhaeltnisse/neu" element={<TenancyEditPage />} />
            <Route
              path="objekte/:propertyId/mietverhaeltnisse/:tenancyId"
              element={<TenancyEditPage />}
            />
            <Route path="abrechnung/neu" element={<WizardPage />} />
            <Route path="abrechnung/neu/:step" element={<WizardPage />} />
            <Route path="sicherung" element={<PlaceholderPage title="Datensicherung" />} />
            <Route path="ueber" element={<AboutPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </RepositoryProvider>
  );
}
