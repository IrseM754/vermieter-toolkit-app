import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './Layout';
import { HeatingItemEditPage } from './pages/HeatingItemEditPage';
import { CostItemEditPage } from './pages/CostItemEditPage';
import { AboutPage } from './pages/AboutPage';
import { NewStatementPage } from './pages/NewStatementPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { PropertyEditPage } from './pages/PropertyEditPage';
import { RepositoryProvider } from './repository';
import { StartPage } from './pages/StartPage';
import { StatementsPage } from './pages/StatementsPage';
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
            <Route path="abrechnungen" element={<StatementsPage />} />
            <Route path="abrechnung/neu" element={<NewStatementPage />} />
            <Route path="abrechnung/:statementId" element={<WizardPage />} />
            <Route path="abrechnung/:statementId/:step" element={<WizardPage />} />
            <Route path="abrechnung/:statementId/kosten/neu" element={<CostItemEditPage />} />
            <Route path="abrechnung/:statementId/kosten/:itemId" element={<CostItemEditPage />} />
            <Route
              path="abrechnung/:statementId/heizkosten/neu"
              element={<HeatingItemEditPage />}
            />
            <Route
              path="abrechnung/:statementId/heizkosten/:itemId"
              element={<HeatingItemEditPage />}
            />
            <Route path="sicherung" element={<PlaceholderPage title="Datensicherung" />} />
            <Route path="ueber" element={<AboutPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </RepositoryProvider>
  );
}
