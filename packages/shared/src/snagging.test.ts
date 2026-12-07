import { describe, expect, it } from 'vitest';
import { canTransition, dlpEnd, isOverdue, readiness, retentionRelease, targetDate, tradeStats, verifySchema, type SnagLike } from './snagging';

const s = (severity: SnagLike['severity'], status: SnagLike['status'] = 'OPEN', extra: Partial<SnagLike> = {}): SnagLike => ({ severity, status, trade: 'PAINTING', target: '2026-04-10', reopened: 0, ...extra });

describe('snagging and handover', () => {
  it('sets targets by severity', () => {
    expect(targetDate('2026-04-01', 'CRITICAL')).toBe('2026-04-03');
    expect(targetDate('2026-04-01', 'MINOR')).toBe('2026-04-15');
  });

  it('blocks handover on critical, major or too many minor snags', () => {
    expect(readiness([s('MINOR'), s('MINOR'), s('MAJOR', 'CLOSED')])).toEqual({ ready: true, blockers: [] });
    expect(readiness([s('MAJOR', 'FIXED')]).ready).toBe(false);
    expect(readiness([s('MINOR'), s('MINOR'), s('MINOR'), s('MINOR')]).blockers).toEqual(['4 minor (max 3)']);
  });

  it('only allows the fix/verify loop', () => {
    expect(canTransition('OPEN', 'FIX')).toBe(true);
    expect(canTransition('OPEN', 'ACCEPT')).toBe(false);
    expect(canTransition('FIXED', 'REJECT')).toBe(true);
    expect(canTransition('CLOSED', 'FIX')).toBe(false);
    expect(verifySchema.safeParse({ snagId: crypto.randomUUID(), accept: false }).success).toBe(false);
  });

  it('tracks overdue and reopen rate per trade', () => {
    expect(isOverdue(s('MAJOR'), '2026-04-11')).toBe(true);
    expect(isOverdue(s('MAJOR', 'FIXED'), '2026-04-11')).toBe(false);
    const stats = tradeStats([s('MINOR', 'OPEN', { reopened: 1 }), s('MINOR', 'CLOSED')], '2026-04-01');
    expect(stats).toEqual([{ trade: 'PAINTING', open: 1, awaiting: 0, overdue: 0, reopenRate: 0.5 }]);
  });

  it('releases retention in two stages', () => {
    const pkg = { contractValue: 1_000_001, retentionBps: 500, released: [] as Array<'PRACTICAL_COMPLETION' | 'END_OF_DLP'> };
    expect(retentionRelease(pkg, 'PRACTICAL_COMPLETION', { allHandedOver: true, dlpEnded: false, openSnags: 0 })).toEqual({ amount: 25_000, problem: null });
    expect(retentionRelease(pkg, 'PRACTICAL_COMPLETION', { allHandedOver: false, dlpEnded: false, openSnags: 0 }).problem).toMatch(/handed over/);
    expect(retentionRelease(pkg, 'END_OF_DLP', { allHandedOver: true, dlpEnded: true, openSnags: 0 }).problem).toMatch(/first half/);
    expect(retentionRelease({ ...pkg, released: ['PRACTICAL_COMPLETION'] }, 'END_OF_DLP', { allHandedOver: true, dlpEnded: true, openSnags: 0 })).toEqual({ amount: 25_000, problem: null });
    expect(retentionRelease({ ...pkg, released: ['PRACTICAL_COMPLETION'] }, 'END_OF_DLP', { allHandedOver: true, dlpEnded: true, openSnags: 2 }).problem).toMatch(/open/);
    expect(dlpEnd('2026-04-01')).toBe('2027-04-01');
  });
});
