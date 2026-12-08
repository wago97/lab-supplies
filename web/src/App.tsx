import type React from 'react';
import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { ToastProvider } from './components/Toast';
import { ConfirmProvider } from './components/Confirm';
import { SessionGate, useSession } from './lib/session';
import { AppShell } from './components/AppShell';
import { Login } from './pages/Login';
import { Home } from './pages/Home';
import { OrderRequest } from './pages/OrderRequest';
import { Approvals } from './pages/Approvals';
import { FinalOrder } from './pages/FinalOrder';
import { Receiving } from './pages/Receiving';
import { Inventory } from './pages/Inventory';
import { Notify } from './pages/Notify';
import { Settings } from './pages/Settings';
import { Inbox } from './pages/Inbox';
import { Search } from './pages/Search';
import { RoundSummary } from './pages/RoundSummary';
import { Cell } from './pages/Cell';
import { Ecoli } from './pages/Ecoli';
import { StoreApprove } from './pages/StoreApprove';
import { ItemDrawerProvider } from './components/ItemDrawer';
import { isAdminish, hasApproval } from '../../server/src/domain/scope';

function Guard({ when, children }: { when: (s: ReturnType<typeof useSession>) => boolean; children: React.ReactElement }) {
  const s = useSession();
  return when(s) ? children : <Navigate to="/" replace />;
}

export function App() {
  return (
    <ToastProvider>
      <SessionGate login={(onLogin, error) => <Login onLogin={onLogin} error={error} />}>
        <ConfirmProvider>
          <ItemDrawerProvider>
            <HashRouter>
              <Routes>
                <Route element={<AppShell />}>
                  <Route index element={<Home />} />
                  <Route path="order" element={<OrderRequest />} />
                  <Route path="inventory" element={<Inventory />} />
                  <Route path="inventory/:siteId" element={<Inventory />} />
                  <Route path="inbox" element={<Inbox />} />
                  <Route path="search" element={<Search />} />
                  <Route path="cell" element={<Cell />} />
                  <Route path="ecoli" element={<Ecoli />} />
                  <Route path="storage-approve" element={<Guard when={(s) => isAdminish(s.me.scope)}><StoreApprove /></Guard>} />
                  <Route path="summary" element={<Guard when={(s) => hasApproval(s.me.scope) || isAdminish(s.me.scope)}><RoundSummary /></Guard>} />
                  <Route path="approvals" element={<Guard when={(s) => hasApproval(s.me.scope)}><Approvals /></Guard>} />
                  <Route path="receiving" element={<Guard when={(s) => hasApproval(s.me.scope) || isAdminish(s.me.scope)}><Receiving /></Guard>} />
                  <Route path="final" element={<Guard when={(s) => isAdminish(s.me.scope)}><FinalOrder /></Guard>} />
                  <Route path="notify" element={<Guard when={(s) => isAdminish(s.me.scope)}><Notify /></Guard>} />
                  <Route path="settings" element={<Guard when={(s) => isAdminish(s.me.scope)}><Settings /></Guard>} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </HashRouter>
          </ItemDrawerProvider>
        </ConfirmProvider>
      </SessionGate>
    </ToastProvider>
  );
}
