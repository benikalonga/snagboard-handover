import { Router } from 'express';
import { pool } from '../db/pool';
import { ah, ctxOf } from '../http/context';

export const domainRouter = Router();

/** Snag counts per trade: open, awaiting verification, overdue and reopened. */
domainRouter.get(
  '/reports/trades',
  ah(async (_req, res) => {
    const ctx = ctxOf(res);
    if (!ctx.scopes.length) return res.json({ rows: [] });
    const rows = await pool.query(
      `SELECT project, trade,
              SUM(status = 'OPEN') AS open, SUM(status = 'FIXED') AS awaiting,
              SUM(status = 'OPEN' AND target < CURRENT_DATE) AS overdue, SUM(reopened > 0) AS reopened, COUNT(*) AS total
       FROM snags WHERE project IN (?) GROUP BY project, trade ORDER BY project, trade`,
      [ctx.scopes],
    );
    res.json({ rows: rows.map((r: Record<string, unknown>) => ({ project: r.project, trade: r.trade, open: Number(r.open), awaiting: Number(r.awaiting), overdue: Number(r.overdue), reopened: Number(r.reopened), total: Number(r.total) })) });
  }),
);
