import { useLiveQuery } from 'dexie-react-hooks';
import { readiness, tradeStats } from '@snagboard/shared';
import { Card, Empty, Stat } from '../components/ui';
import { db } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

/** Handover readiness per unit and the trade scoreboard. */
export function Units() {
  const { hasRole } = useScope();
  const units = useLiveQuery(() => db.units.orderBy('id').toArray(), [], []);
  const snags = useLiveQuery(() => db.snags.toArray(), [], []);
  const now = today();
  const handed = units.filter((u) => u.handedOverOn).length;
  const stats = tradeStats(snags, now);
  return (
    <>
      <div className="stats">
        <Stat label="Handed over" value={`${handed}/${units.length}`} tone={handed === units.length && units.length ? 'ok' : undefined} />
        <Stat label="Open snags" value={snags.filter((s) => s.status === 'OPEN').length} />
        <Stat label="Awaiting check" value={snags.filter((s) => s.status === 'FIXED').length} />
      </div>
      <div className="units-grid">
        {units.map((u) => {
          const r = readiness(snags.filter((s) => s.unit === u.id));
          return (
            <div key={u.id} className={`unit-tile ${u.handedOverOn ? 'handed' : r.ready ? 'ready' : ''}`}>
              <strong>{u.id}</strong>
              <p className="muted">{u.handedOverOn ? `handed over ${u.handedOverOn}` : r.ready ? 'ready for handover' : r.blockers.join(', ')}</p>
              {!u.handedOverOn && r.ready && hasRole('MANAGER') && <button className="small primary" onClick={() => void queue('unit', 'handover', { unit: u.id, date: now })}>Hand over</button>}
            </div>
          );
        })}
      </div>
      <Card title="Trades">
        {stats.length === 0 ? <Empty>No snags yet.</Empty> : (
          <table>
            <thead><tr><th>Trade</th><th className="num">Open</th><th className="num">Awaiting</th><th className="num">Overdue</th><th className="num">Reopened</th></tr></thead>
            <tbody>{stats.map((t) => <tr key={t.trade}><td>{t.trade.toLowerCase()}</td><td className="num">{t.open}</td><td className="num">{t.awaiting}</td><td className="num">{t.overdue}</td><td className="num">{Math.round(t.reopenRate * 100)} %</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
