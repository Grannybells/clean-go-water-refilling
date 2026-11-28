import { pool } from '../config/database';

/* Seeding disabled — using actual data.
import { RowDataPacket } from '../config/database';
import { createBranch, branchExists } from '../models/branchModel';

const BRANCHES: Array<{ branch_id: string; branch_name: string; branch_address: string }> = [
  { branch_id: 'MCH', branch_name: 'Marcos Highway',          branch_address: 'Marcos Highway' },
  { branch_id: 'ABA', branch_name: 'A. Bonifacio Avenue',     branch_address: 'A. Bonifacio Avenue' },
  { branch_id: 'ARP', branch_name: 'Acop, Rosales, Pangasinan', branch_address: 'Acop, Rosales, Pangasinan' },
  { branch_id: 'ANR', branch_name: 'Angono, Rizal',           branch_address: 'Angono, Rizal' },
];

const randomLat = (): number => +(Math.random() * (18.5 - 6.0) + 6.0).toFixed(7);
const randomLng = (): number => +(Math.random() * (126.5 - 117.0) + 117.0).toFixed(7);

const resolveSeederId = async (): Promise<number | null> => {
  const [rows] = await pool.query<RowDataPacket>(
    "SELECT TOP 1 id FROM users WHERE role = 'owner' ORDER BY id ASC"
  );
  return (rows[0]?.id as number | undefined) ?? null;
};
*/

const run = async (): Promise<void> => {
  console.log('seedBranches is disabled — using actual data.');
  await pool.end();
};

run().catch(async (err) => {
  console.error('Branch seed failed:', err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
