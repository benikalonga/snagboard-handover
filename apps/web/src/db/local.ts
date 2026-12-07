import type { Table } from 'dexie';
import type { RetentionStage, Severity, SnagStatus, Trade } from '@snagboard/shared';
import { BASE_STORES, BaseDb, type Pending } from './base';

export interface Unit extends Pending { id: string; block: string; rooms: string[]; handedOverOn: string | null }
export interface Step { at: string; by: string; action: string; note?: string }
export interface Snag extends Pending { id: string; unit: string; room: string; trade: Trade; severity: Severity; description: string; raisedOn: string; target: string; status: SnagStatus; reopened: number; history: Step[] }
export interface Package { id: string; trade: Trade; contractor: string; contractValue: number; retentionBps: number; releases: Array<{ stage: RetentionStage; amount: number; on: string }> }

class SnagboardDb extends BaseDb {
  declare units: Table<Unit, string>;
  declare snags: Table<Snag, string>;
  declare packages: Table<Package, string>;

  constructor() {
    super('snagboard');
    this.version(1).stores({ ...BASE_STORES, units: 'id, block', snags: 'id, unit, trade, status', packages: 'id, trade' });
  }
}

export const db = new SnagboardDb();

export const ENTITY_TABLES: Record<string, string> = { unit: 'units', snag: 'snags', package: 'packages' };
