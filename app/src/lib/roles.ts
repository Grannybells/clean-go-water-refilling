import { api } from "./api";

export interface Role {
  role_id: number;
  role_name: string;
  description: string | null;
  created_at: string;
  user_count: number;
}

export async function listRoles(): Promise<Role[]> {
  const { roles } = await api.get<{ roles: Role[] }>("/api/settings/roles");
  return roles;
}

export interface RoleOption {
  role_name: string;
  description: string | null;
}

export async function listRoleOptions(): Promise<RoleOption[]> {
  const { roles } = await api.get<{ roles: RoleOption[] }>(
    "/api/role-options",
  );
  return roles;
}

export async function createRole(
  role_name: string,
  description: string | null,
): Promise<Role> {
  const { role } = await api.post<{ role: Role }>("/api/settings/roles", {
    role_name,
    description,
  });
  return role;
}

export async function updateRole(
  name: string,
  description: string | null,
): Promise<Role> {
  const { role } = await api.patch<{ role: Role }>(
    `/api/settings/roles/${encodeURIComponent(name)}`,
    { description },
  );
  return role;
}

export async function deleteRole(name: string): Promise<void> {
  await api.delete(`/api/settings/roles/${encodeURIComponent(name)}`);
}
