import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { TRADES, isOverdue, type SnagStatus, type Trade } from '@snagboard/shared';
import { Card, Empty, Tabs, Tag } from '../components/ui';
import { db, type Snag } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

const VIEWS = ['OPEN', 'FIXED', 'CLOSED'] as const;

export function Snags() {
  const [status, setStatus] = useState<SnagStatus>('OPEN');
  const [trade, setTrade] = useState<Trade | ''>('');
  const snags = useLiveQuery(() => db.snags.where('status').equals(status).sortBy('target'), [status], []);
  const list = snags.filter((s) => !trade || s.trade === trade);
  return (
    <>
      <Tabs value={status} options={VIEWS} onChange={setStatus} />
      <select value={trade} onChange={(e) => setTrade(e.target.value as Trade | '')}><option value="">All trades</option>{TRADES.map((t) => <option key={t}>{t}</option>)}</select>
      <Card title={`${list.length} ${status.toLowerCase()} snag(s)`}>
        {list.length === 0 ? <Empty>Nothing here.</Empty> : <ul className="list">{list.map((s) => <Row key={s.id} s={s} />)}</ul>}
      </Card>
    </>
  );
}

function Row({ s }: { s: Snag }) {
  const { hasRole } = useScope();
  const late = isOverdue(s, today());
  return (
    <li className={`snag ${s.severity}`} style={{ display: 'block' }}>
      <div className="spread">
        <strong>{s.unit} · {s.room.replace('_', ' ')}</strong>
        <span className="row">{s.reopened > 0 && <Tag tone="warn">reopened ×{s.reopened}</Tag>}<Tag tone={late ? 'danger' : undefined}>{late ? 'overdue' : `by ${s.target}`}</Tag></span>
      </div>
      <p>{s.trade.toLowerCase()} · {s.description}</p>
      {s.history.length > 0 && <p className="muted">{s.history.map((h) => `${h.action.toLowerCase()} ${h.at.slice(5)}${h.note ? ` (${h.note})` : ''}`).join(' → ')}</p>}
      <div className="row">
        {s.status === 'OPEN' && hasRole('CONTRACTOR') && <button className="small primary" onClick={() => void queue('snag', 'fix', { snagId: s.id })}>Mark fixed</button>}
        {s.status === 'FIXED' && hasRole('INSPECTOR') && (
          <>
            <button className="small primary" onClick={() => void queue('snag', 'verify', { snagId: s.id, accept: true })}>Accept</button>
            <button className="small ghost" onClick={() => { const reason = prompt('Why is it not fixed?'); if (reason && reason.length >= 3) void queue('snag', 'verify', { snagId: s.id, accept: false, reason }); }}>Reject</button>
          </>
        )}
      </div>
    </li>
  );
}
