import {
  canTransition,
  dlpEnd,
  fixSchema,
  handoverSchema,
  raiseSchema,
  readiness,
  releaseSchema,
  retentionRelease,
  targetDate,
  verifySchema,
  type RetentionStage,
  type Severity,
  type SnagStatus,
  type Trade,
} from '@snagboard/shared';
import type { Conn } from '../db/pool';
import { DomainError, NotFoundError, invariant } from '../errors';
import type { RequestContext } from '../http/context';
import type { Change, CommandRegistry } from '../sync/engine';

const today = () => new Date().toISOString().slice(0, 10);
const parse = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
interface Step { at: string; by: string; action: string; note?: string }

function requireRole(ctx: RequestContext, role: string): void {
  if (!ctx.roles.includes(role)) throw new DomainError(`Requires role ${role}`, 'FORBIDDEN');
}
function requireScope(ctx: RequestContext, project: string): void {
  if (!ctx.scopes.includes(project)) throw new DomainError(`Device is not scoped to ${project}`, 'FORBIDDEN');
}

function snagData(s: Record<string, unknown>) {
  return { id: s.id, unit: s.unit, room: s.room, trade: s.trade, severity: s.severity, description: s.description, raisedOn: s.raised_on, target: s.target, status: s.status, reopened: s.reopened, history: parse<Step[]>(s.history) };
}

async function lockSnag(conn: Conn, id: string, ctx: RequestContext) {
  const [s] = await conn.query('SELECT * FROM snags WHERE id = ? FOR UPDATE', [id]);
  if (!s) throw new NotFoundError('Snag');
  requireScope(ctx, s.project);
  return s;
}

async function saveStep(conn: Conn, s: Record<string, unknown>, status: SnagStatus, step: Step, reopen = false): Promise<Change> {
  const history = [...parse<Step[]>(s.history), step];
  await conn.query('UPDATE snags SET status = ?, reopened = reopened + ?, history = ? WHERE id = ?', [status, reopen ? 1 : 0, JSON.stringify(history), s.id]);
  const [row] = await conn.query('SELECT * FROM snags WHERE id = ?', [s.id]);
  return { entity: 'snag', id: String(s.id), scope: String(s.project), data: snagData(row) };
}

async function packageChange(conn: Conn, code: string): Promise<Change> {
  const [p] = await conn.query('SELECT * FROM trade_packages WHERE code = ?', [code]);
  const rel = await conn.query('SELECT stage, amount, released_on FROM retention_releases WHERE package = ?', [code]);
  return {
    entity: 'package', id: code, scope: p.project,
    data: { id: code, trade: p.trade, contractor: p.contractor, contractValue: Number(p.contract_value), retentionBps: p.retention_bps, releases: rel.map((r: Record<string, unknown>) => ({ stage: r.stage, amount: Number(r.amount), on: r.released_on })) },
  };
}

export const snaggingCommands: CommandRegistry = {
  'snag.raise': async (conn, raw, ctx) => {
    const d = raiseSchema.parse(raw);
    requireRole(ctx, 'INSPECTOR');
    const [u] = await conn.query('SELECT * FROM units WHERE code = ?', [d.unit]);
    if (!u) throw new NotFoundError(`Unit ${d.unit}`);
    requireScope(ctx, u.project);
    invariant(parse<string[]>(u.rooms).includes(d.room), `${d.unit} has no room ${d.room}`);
    invariant(d.raisedOn <= today(), 'Date is in the future');
    // Snags raised after handover are defects in the liability period; the target clock is the same.
    const target = targetDate(d.raisedOn, d.severity as Severity);
    const history: Step[] = [{ at: d.raisedOn, by: ctx.actorId, action: u.handed_over_on ? 'RAISED_IN_DLP' : 'RAISED' }];
    await conn.query('INSERT INTO snags (id, project, unit, room, trade, severity, description, raised_on, target, raised_by, history) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [d.id, u.project, d.unit, d.room, d.trade, d.severity, d.description, d.raisedOn, target, ctx.actorId, JSON.stringify(history)]);
    return [{ entity: 'snag', id: d.id, scope: u.project, data: { ...d, target, status: 'OPEN', reopened: 0, history } }];
  },

  'snag.fix': async (conn, raw, ctx) => {
    const d = fixSchema.parse(raw);
    requireRole(ctx, 'CONTRACTOR');
    const s = await lockSnag(conn, d.snagId, ctx);
    invariant(canTransition(s.status, 'FIX'), `Snag is ${s.status.toLowerCase()}`);
    return [await saveStep(conn, s, 'FIXED', { at: today(), by: ctx.actorId, action: 'FIXED', note: d.note })];
  },

  /** Inspector closes a fixed snag or rejects it back to the trade (counted as a reopen); not the person who fixed it. */
  'snag.verify': async (conn, raw, ctx) => {
    const d = verifySchema.parse(raw);
    requireRole(ctx, 'INSPECTOR');
    const s = await lockSnag(conn, d.snagId, ctx);
    invariant(canTransition(s.status, d.accept ? 'ACCEPT' : 'REJECT'), 'Only fixed snags can be verified');
    const fixer = [...parse<Step[]>(s.history)].reverse().find((h) => h.action === 'FIXED')?.by;
    invariant(fixer !== ctx.actorId, 'The person who fixed a snag cannot verify it');
    return [await saveStep(conn, s, d.accept ? 'CLOSED' : 'OPEN', { at: today(), by: ctx.actorId, action: d.accept ? 'CLOSED' : 'REJECTED', note: d.reason }, !d.accept)];
  },

  'unit.handover': async (conn, raw, ctx) => {
    const d = handoverSchema.parse(raw);
    requireRole(ctx, 'MANAGER');
    const [u] = await conn.query('SELECT * FROM units WHERE code = ? FOR UPDATE', [d.unit]);
    if (!u) throw new NotFoundError(`Unit ${d.unit}`);
    requireScope(ctx, u.project);
    invariant(!u.handed_over_on, 'Unit is already handed over');
    invariant(d.date <= today(), 'Handover date is in the future');
    const snags = await conn.query('SELECT severity, status, trade, target, reopened FROM snags WHERE unit = ?', [d.unit]);
    const r = readiness(snags.map((x: Record<string, unknown>) => ({ severity: x.severity as Severity, status: x.status as SnagStatus, trade: x.trade as Trade, target: String(x.target), reopened: Number(x.reopened) })));
    invariant(r.ready, `Not ready: ${r.blockers.join(', ')} open`);
    await conn.query('UPDATE units SET handed_over_on = ? WHERE code = ?', [d.date, d.unit]);
    return [{ entity: 'unit', id: d.unit, scope: u.project, data: { id: d.unit, block: u.block, rooms: parse(u.rooms), handedOverOn: d.date } }];
  },

  'retention.release': async (conn, raw, ctx) => {
    const d = releaseSchema.parse(raw);
    requireRole(ctx, 'MANAGER');
    const [p] = await conn.query('SELECT * FROM trade_packages WHERE code = ? FOR UPDATE', [d.packageId]);
    if (!p) throw new NotFoundError(`Package ${d.packageId}`);
    requireScope(ctx, p.project);
    const released = (await conn.query('SELECT stage FROM retention_releases WHERE package = ?', [p.code])).map((r: Record<string, unknown>) => r.stage as RetentionStage);
    const [{ total, handed, last }] = await conn.query('SELECT COUNT(*) AS total, COUNT(handed_over_on) AS handed, MAX(handed_over_on) AS last FROM units WHERE project = ?', [p.project]);
    const [{ open }] = await conn.query("SELECT COUNT(*) AS open FROM snags WHERE project = ? AND trade = ? AND status <> 'CLOSED'", [p.project, p.trade]);
    const allHandedOver = Number(total) > 0 && Number(handed) === Number(total);
    const res = retentionRelease({ contractValue: Number(p.contract_value), retentionBps: p.retention_bps, released }, d.stage, { allHandedOver, dlpEnded: allHandedOver && !!last && dlpEnd(String(last)) <= today(), openSnags: Number(open) });
    if (res.problem) throw new DomainError(res.problem);
    await conn.query('INSERT INTO retention_releases (package, stage, amount, released_on, released_by) VALUES (?, ?, ?, ?, ?)', [p.code, d.stage, res.amount, today(), ctx.actorId]);
    return [await packageChange(conn, p.code)];
  },
};
