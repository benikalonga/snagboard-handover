import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useSyncState } from '../hooks/useSyncState';
import { syncManager } from '../sync/manager';

export interface NavItem {
  to: string;
  label: string;
  icon: string;
  primary?: boolean;
}

interface Props {
  title: string;
  scope: string;
  nav: NavItem[];
  children: ReactNode;
}

function SyncBadge() {
  const { state, pending, issues } = useSyncState();
  const label = state === 'offline' ? 'Offline' : state === 'syncing' ? 'Syncing' : state === 'error' ? 'Retry' : 'Synced';
  return (
    <button type="button" className={`sync sync-${state}`} onClick={() => syncManager.kick()} aria-label="Sync now">
      {label}
      {pending > 0 && <i>{pending} queued</i>}
      {issues > 0 && <i className="bad">{issues} failed</i>}
    </button>
  );
}

/** Mobile-first: large-title header and a floating rounded dock; the primary action sits raised in the middle. */
export function Layout({ title, scope, nav, children }: Props) {
  return (
    <div className="shell">
      <header className="hero chrome">
        <div className="spread">
          <span className="scope">{scope}</span>
          <SyncBadge />
        </div>
        <h1>{title}</h1>
      </header>
      <main className="content">{children}</main>
      <nav className="dock chrome">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={n.primary ? 'primary' : ''} aria-label={n.label}>
            <span className="ico" aria-hidden>{n.icon}</span>
            <span className="lbl">{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
