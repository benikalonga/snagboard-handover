import { useLiveQuery } from 'dexie-react-hooks';
import { applyBps, dlpEnd, formatMinor, retentionRelease, type RetentionStage } from '@snagboard/shared';
import { Card, Empty, Tag } from '../components/ui';
import { db } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

const money = (n: number) => formatMinor(n, 'USD');

export function Retention() {
  const { hasRole } = useScope();
  const packages = useLiveQuery(() => db.packages.toArray(), [], []);
  const units = useLiveQuery(() => db.units.toArray(), [], []);
  const snags = useLiveQuery(() => db.snags.where('status').anyOf('OPEN', 'FIXED').toArray(), [], []);
  const allHandedOver = units.length > 0 && units.every((u) => u.handedOverOn);
  const last = units.map((u) => u.handedOverOn ?? '').sort().at(-1) ?? '';
  const dlp = allHandedOver && last ? dlpEnd(last) : null;
  if (!packages.length) return <Empty>Trade packages appear after the first sync.</Empty>;
  return (
    <>
      <p className="muted">{allHandedOver ? `Practical completion reached. Defects liability period ends ${dlp}.` : `Practical completion when every unit is handed over (${units.filter((u) => u.handedOverOn).length}/${units.length}).`}</p>
      {packages.map((p) => {
        const held = applyBps(p.contractValue, p.retentionBps);
        const released = p.releases.map((r) => r.stage);
        const open = snags.filter((s) => s.trade === p.trade).length;
        const ctx = { allHandedOver, dlpEnded: !!dlp && dlp <= today(), openSnags: open };
        return (
          <Card key={p.id} title={`${p.trade} · ${p.contractor}`} actions={open ? <Tag tone="warn">{open} open</Tag> : <Tag tone="ok">clear</Tag>}>
            <p>Contract {money(p.contractValue)} · retention {p.retentionBps / 100} % = <b>{money(held)}</b> · released {money(p.releases.reduce((s, r) => s + r.amount, 0))}</p>
            <div className="row">
              {(['PRACTICAL_COMPLETION', 'END_OF_DLP'] as RetentionStage[]).map((stage) => {
                const r = retentionRelease({ ...p, released }, stage, ctx);
                const done = p.releases.find((x) => x.stage === stage);
                return done ? <Tag key={stage} tone="ok">{stage === 'END_OF_DLP' ? 'final' : 'first'} half {money(done.amount)} on {done.on}</Tag>
                  : <button key={stage} className="small" disabled={!!r.problem || !hasRole('MANAGER')} title={r.problem ?? ''} onClick={() => void queue('retention', 'release', { packageId: p.id, stage })}>Release {stage === 'END_OF_DLP' ? 'final' : 'first'} half{r.amount ? ` ${money(r.amount)}` : ''}</button>;
              })}
            </div>
          </Card>
        );
      })}
    </>
  );
}
