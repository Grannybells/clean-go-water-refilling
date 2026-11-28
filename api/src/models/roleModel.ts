import { RowDataPacket, ResultSetHeader, pool } from '../config/database';

export interface Role {
  role_id: number;
  role_name: string;
  description: string | null;
  created_at: Date;
  user_count: number;
}

export const listRoles = async (): Promise<Role[]> => {
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT r.role_id, r.role_name, r.description, r.created_at,
            COALESCE(u.n, 0) AS user_count
       FROM user_roles r
       LEFT JOIN (
         SELECT role, COUNT(*) AS n FROM users GROUP BY role
       ) u ON u.role = r.role_name
       ORDER BY r.role_name ASC`
  );
  return rows as Role[];
};

export const findRoleByName = async (name: string): Promise<Role | null> => {
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT TOP 1 r.role_id, r.role_name, r.description, r.created_at,
            COALESCE(u.n, 0) AS user_count
       FROM user_roles r
       LEFT JOIN (
         SELECT role, COUNT(*) AS n FROM users GROUP BY role
       ) u ON u.role = r.role_name
      WHERE r.role_name = ?`,
    [name]
  );
  return (rows[0] as Role) ?? null;
};

export const createRole = async (
  name: string,
  description: string | null
): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    'INSERT INTO user_roles (role_name, description) VALUES (?, ?)',
    [name, description]
  );
  return result.insertId ?? 0;
};

export const updateRole = async (
  name: string,
  description: string | null
): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE user_roles SET description = ? WHERE role_name = ?',
    [description, name]
  );
  return result.affectedRows ?? 0;
};

export const deleteRole = async (name: string): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    'DELETE FROM user_roles WHERE role_name = ?',
    [name]
  );
  return result.affectedRows ?? 0;
};

export const countUsersInRole = async (name: string): Promise<number> => {
  const [rows] = await pool.query<RowDataPacket>(
    'SELECT COUNT(*) AS n FROM users WHERE role = ?',
    [name]
  );
  return Number(rows[0]?.n ?? 0);
};
