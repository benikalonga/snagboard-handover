import { z } from 'zod';
import { applyBps } from './money';
import { codeSchema, idSchema, isoDateSchema } from './sync';

export const TRADES = ['PLUMBING', 'ELECTRICAL', 'PAINTING', 'JOINERY', 'TILING', 'GLAZING', 'FLOORING'] as const;
export type Trade = (typeof TRADES)[number];
export const SEVERITIES = { CRITICAL: 2, MAJOR: 7, MINOR: 14 } as const;
export type Severity = keyof typeof SEVERITIES;
export type SnagStatus = 'OPEN' | 'FIXED' | 'CLOSED';

/** A unit can be handed over with no critical or major snag open and at most this many minor ones. */
export const MAX_MINOR_AT_HANDOVER = 3;
export const DLP_MONTHS = 12;

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const targetDate = (raisedOn: string, severity: Severity) => addDays(raisedOn, SEVERITIES[severity]);

export interface SnagLike { severity: Severity; status: SnagStatus; trade: Trade; target: string; reopened: number }

export function readiness(snags: SnagLike[]): { ready: boolean; blockers: string[] } {
  const open = snags.filter((s) => s.status !== 'CLOSED');
  const blockers: string[] = [];
  const crit = open.filter((s) => s.severity === 'CRITICAL').length;
  const major = open.filter((s) => s.severity === 'MAJOR').length;
  const minor = open.filter((s) => s.severity === 'MINOR').length;
  if (crit) blockers.push(`${crit} critical`);
  if (major) blockers.push(`${major} major`);
  if (minor > MAX_MINOR_AT_HANDOVER) blockers.push(`${minor} minor (max ${MAX_MINOR_AT_HANDOVER})`);
  return { ready: blockers.length === 0, blockers };
}

/** Allowed snag transitions: contractor marks fixed; inspector closes or rejects (reopens). */
export function canTransition(status: SnagStatus, action: 'FIX' | 'ACCEPT' | 'REJECT'): boolean {
  if (action === 'FIX') return status === 'OPEN';
  return status === 'FIXED';
}

export const isOverdue = (s: Pick<SnagLike, 'status' | 'target'>, today: string) => s.status === 'OPEN' && s.target < today;

export function tradeStats(snags: SnagLike[], today: string) {
  return TRADES.map((trade) => {
    const mine = snags.filter((s) => s.trade === trade);
    return {
      trade,
      open: mine.filter((s) => s.status === 'OPEN').length,
      awaiting: mine.filter((s) => s.status === 'FIXED').length,
      overdue: mine.filter((s) => isOverdue(s, today)).length,
      reopenRate: mine.length ? mine.filter((s) => s.reopened > 0).length / mine.length : 0,
    };
  }).filter((t) => t.open + t.awaiting + t.overdue > 0 || t.reopenRate > 0);
}

export type RetentionStage = 'PRACTICAL_COMPLETION' | 'END_OF_DLP';

/**
 * Retention held on a trade package: half is released at practical completion (every unit handed
 * over), the rest at the end of the defects liability period, and only with no open snags for that trade.
 */
export function retentionRelease(p: { contractValue: number; retentionBps: number; released: RetentionStage[] }, stage: RetentionStage, ctx: { allHandedOver: boolean; dlpEnded: boolean; openSnags: number }): { amount: number; problem: string | null } {
  const held = applyBps(p.contractValue, p.retentionBps);
  const half = Math.floor(held / 2);
  if (p.released.includes(stage)) return { amount: 0, problem: 'Already released' };
  if (ctx.openSnags > 0) return { amount: 0, problem: `${ctx.openSnags} snag(s) of this trade are still open` };
  if (stage === 'PRACTICAL_COMPLETION') return ctx.allHandedOver ? { amount: half, problem: null } : { amount: 0, problem: 'Not every unit is handed over' };
  if (!p.released.includes('PRACTICAL_COMPLETION')) return { amount: 0, problem: 'Release the first half at practical completion first' };
  return ctx.dlpEnded ? { amount: held - half, problem: null } : { amount: 0, problem: 'The defects liability period has not ended' };
}

export function dlpEnd(lastHandover: string): string {
  const d = new Date(`${lastHandover}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + DLP_MONTHS);
  return d.toISOString().slice(0, 10);
}

export const raiseSchema = z.object({ id: idSchema, unit: codeSchema, room: z.string().min(2).max(24), trade: z.enum(TRADES), severity: z.enum(['CRITICAL', 'MAJOR', 'MINOR']), description: z.string().min(3).max(200), raisedOn: isoDateSchema });
export const fixSchema = z.object({ snagId: idSchema, note: z.string().max(200).optional() });
export const verifySchema = z.object({ snagId: idSchema, accept: z.boolean(), reason: z.string().max(200).optional() }).refine((v) => v.accept || (v.reason?.length ?? 0) >= 3, { message: 'A rejection needs a reason', path: ['reason'] });
export const handoverSchema = z.object({ unit: codeSchema, date: isoDateSchema });
export const releaseSchema = z.object({ packageId: codeSchema, stage: z.enum(['PRACTICAL_COMPLETION', 'END_OF_DLP']) });
