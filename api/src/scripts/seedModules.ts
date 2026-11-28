import { pool } from '../config/database';

/* Seeding disabled — using actual data.
import { RowDataPacket } from '../config/database';
import { MODULE_CATALOG, ROLE_TO_DEFAULT_GROUP } from '../config/modules';
*/

const run = async (): Promise<void> => {
  console.log('seedModules is disabled — using actual data.');
  await pool.end();
};

/* Original seeding logic preserved for reference:
const runOriginal = async (): Promise<void> => {
  console.log('Seeding modules catalog...');
  for (const m of MODULE_CATALOG) {
    await pool.query(
      `MERGE INTO modules WITH (HOLDLOCK) AS target
       USING (SELECT ? AS module_name, ? AS page, ? AS action, ? AS description) AS src
         ON target.module_name = src.module_name
       WHEN MATCHED THEN
         UPDATE SET page = src.page, action = src.action, description = src.description
       WHEN NOT MATCHED THEN
         INSERT (module_name, page, action, description)
         VALUES (src.module_name, src.page, src.action, src.description);`,
      [m.module_name, m.page, m.action, m.description]
    );
  }
  console.log(`  ${MODULE_CATALOG.length} modules seeded / updated.`);

  console.log('Backfilling existing users into their default groups...');
  const [users] = await pool.query<RowDataPacket>('SELECT id, role FROM users');
  let assigned = 0;
  for (const u of users) {
    const groupName = ROLE_TO_DEFAULT_GROUP[u.role as string];
    if (!groupName) continue;

    const [existing] = await pool.query<RowDataPacket>(
      'SELECT TOP 1 1 AS ok FROM users_modules_grp WHERE user_id = ? AND group_name = ?',
      [u.id, groupName]
    );
    if (existing.length > 0) continue;

    await pool.query(
      'INSERT INTO users_modules_grp (user_id, group_name, assigned_by) VALUES (?, ?, ?)',
      [u.id, groupName, null]
    );
    console.log(`  user_id=${u.id} (${u.role}) -> ${groupName}`);
    assigned += 1;
  }
  console.log(`  ${assigned} assignments added.`);

  console.log('Done.');
  await pool.end();
};
*/

run().catch(async (err) => {
  console.error('Module seed failed:', err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
