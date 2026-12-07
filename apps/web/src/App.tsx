import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout, type NavItem } from './components/Layout';
import { useScope } from './hooks/useScope';
import { Retention } from './pages/Retention';
import { Settings } from './pages/Settings';
import { Snags } from './pages/Snags';
import { SyncIssues } from './pages/SyncIssues';
import { Units } from './pages/Units';
import { Walk } from './pages/Walk';

const NAV: NavItem[] = [
  { to: '/units', label: 'Units', icon: '▦' },
  { to: '/snags', label: 'Snags', icon: '⚑' },
  { to: '/', label: 'Walk', icon: '+', primary: true },
  { to: '/retention', label: 'Retention', icon: '¤' },
  { to: '/device', label: 'Device', icon: '⚙' },
];

export function App() {
  const { code } = useScope();
  return (
    <Layout title="Snagboard" scope={code} nav={NAV}>
      <Routes>
        <Route path="/" element={<Walk />} />
        <Route path="/units" element={<Units />} />
        <Route path="/snags" element={<Snags />} />
        <Route path="/retention" element={<Retention />} />
        <Route path="/device" element={<><SyncIssues /><Settings /></>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
