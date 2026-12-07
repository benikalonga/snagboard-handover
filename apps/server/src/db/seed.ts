import { emit } from '../sync/engine';
import { pool, withTx } from './pool';

/** PRJ_01: two blocks of four flats and one trade package per trade, identified by codes only. */
const ROOMS = ['KITCHEN', 'LIVING', 'BEDROOM_1', 'BEDROOM_2', 'BATHROOM', 'HALL', 'BALCONY'];
const UNITS = ['A', 'B'].flatMap((block) => [101, 102, 201, 202].map((n) => ({ code: `BLK_${block}-${n}`, block: `BLK_${block}`, rooms: n % 2 ? ROOMS : ROOMS.filter((r) => r !== 'BEDROOM_2') })));
const PACKAGES = [
  ['PKG_PLUMB', 'PLUMBING', 'SUB_PLUMB_01', 18_500_000],
  ['PKG_ELEC', 'ELECTRICAL', 'SUB_ELEC_01', 22_000_000],
  ['PKG_PAINT', 'PAINTING', 'SUB_PAINT_01', 7_400_000],
  ['PKG_JOIN', 'JOINERY', 'SUB_JOIN_01', 12_600_000],
  ['PKG_TILE', 'TILING', 'SUB_TILE_01', 9_800_000],
  ['PKG_GLAZE', 'GLAZING', 'SUB_GLAZE_01', 14_200_000],
  ['PKG_FLOOR', 'FLOORING', 'SUB_FLOOR_01', 8_100_000],
] as const;

async function main(): Promise<void> {
  await withTx(async (conn) => {
    for (const u of UNITS) {
      await conn.query("INSERT IGNORE INTO units (code, project, block, rooms) VALUES (?, 'PRJ_01', ?, ?)", [u.code, u.block, JSON.stringify(u.rooms)]);
      await emit(conn, [{ entity: 'unit', id: u.code, scope: 'PRJ_01', data: { id: u.code, block: u.block, rooms: u.rooms, handedOverOn: null } }]);
    }
    for (const [code, trade, contractor, value] of PACKAGES) {
      await conn.query("INSERT IGNORE INTO trade_packages (code, project, trade, contractor, contract_value, retention_bps) VALUES (?, 'PRJ_01', ?, ?, ?, 500)", [code, trade, contractor, value]);
      await emit(conn, [{ entity: 'package', id: code, scope: 'PRJ_01', data: { id: code, trade, contractor, contractValue: value, retentionBps: 500, releases: [] } }]);
    }
  });
  console.log('Seed complete.');
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
