import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { SEVERITIES, TRADES, targetDate, type Severity, type Trade } from '@snagboard/shared';
import { Card, Empty, Field, PendingTag } from '../components/ui';
import { db } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

/** Fast snag walk: pick the unit once, then room, trade, severity and a short note per snag. */
export function Walk() {
  const { hasRole } = useScope();
  const units = useLiveQuery(() => db.units.toArray(), [], []);
  const [unit, setUnit] = useState('');
  const [room, setRoom] = useState('');
  const [trade, setTrade] = useState<Trade>('PAINTING');
  const [severity, setSeverity] = useState<Severity>('MINOR');
  const [text, setText] = useState('');
  const u = units.find((x) => x.id === unit);
  const raised = useLiveQuery(() => (unit ? db.snags.where('unit').equals(unit).reverse().toArray() : []), [unit], []);
  if (!hasRole('INSPECTOR')) return <Empty>Snag walks need the INSPECTOR role.</Empty>;

  const save = async () => {
    const id = crypto.randomUUID();
    const data = { id, unit, room, trade, severity, description: text, raisedOn: today() };
    await queue('snag', 'raise', data, { table: 'snags', row: { ...data, target: targetDate(data.raisedOn, severity), status: 'OPEN', reopened: 0, history: [] } });
    setText('');
  };

  return (
    <>
      <Field label="Unit"><select value={unit} onChange={(e) => { setUnit(e.target.value); setRoom(''); }}><option value="">Choose a unit…</option>{units.map((x) => <option key={x.id} value={x.id}>{x.id}{x.handedOverOn ? ' (handed over: DLP)' : ''}</option>)}</select></Field>
      {u && (
        <>
          <Card title="Room"><div className="rooms">{u.rooms.map((r) => <button key={r} className={r === room ? 'on' : ''} onClick={() => setRoom(r)}>{r.replace('_', ' ')}</button>)}</div></Card>
          {room && (
            <Card title={`New snag · ${room.replace('_', ' ')}`}>
              <div className="trades">{TRADES.map((t) => <button key={t} className={t === trade ? 'on' : ''} onClick={() => setTrade(t)}>{t.toLowerCase()}</button>)}</div>
              <div className="sev" style={{ margin: '0.75rem 0' }}>{(Object.keys(SEVERITIES) as Severity[]).map((s) => <button key={s} className={`${s} ${s === severity ? 'on' : ''}`} onClick={() => setSeverity(s)}>{s}<br /><small>{SEVERITIES[s]} d</small></button>)}</div>
              <Field label="What is wrong"><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Chipped tile behind basin" maxLength={200} /></Field>
              <button className="primary" disabled={text.length < 3} onClick={() => void save()}>Save snag</button>
            </Card>
          )}
          <Card title={`${raised.length} snag(s) in ${u.id}`}>
            {raised.length === 0 ? <Empty>Clean so far.</Empty> : (
              <ul className="list">{raised.slice(0, 12).map((s) => <li key={s.id} className={`snag ${s.severity}`}><span>{s.room.replace('_', ' ')} · {s.trade.toLowerCase()} · {s.description} <PendingTag pending={s._pending} /></span><span className="muted">{s.status.toLowerCase()}</span></li>)}</ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
