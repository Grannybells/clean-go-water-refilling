import { Request, Response } from 'express';
import {
  countUsersInRole,
  createRole,
  deleteRole,
  findRoleByName,
  listRoles,
  updateRole,
} from '../models/roleModel';

const NAME_RE = /^[a-z0-9_-]{1,50}$/;

export const listRolesHandler = async (
  _req: Request,
  res: Response
): Promise<void> => {
  const roles = await listRoles();
  res.json({ roles });
};

export const listRoleOptionsHandler = async (
  _req: Request,
  res: Response
): Promise<void> => {
  const roles = await listRoles();
  res.json({
    roles: roles.map((r) => ({
      role_name: r.role_name,
      description: r.description,
    })),
  });
};

export const createRoleHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  const body = (req.body ?? {}) as {
    role_name?: unknown;
    description?: unknown;
  };

  if (typeof body.role_name !== 'string' || !NAME_RE.test(body.role_name)) {
    res.status(400).json({
      message:
        'role_name must be 1-50 chars, lowercase letters/digits/underscore/hyphen only',
    });
    return;
  }
  if (
    body.description !== undefined &&
    body.description !== null &&
    typeof body.description !== 'string'
  ) {
    res.status(400).json({ message: 'description must be a string or null' });
    return;
  }

  if (await findRoleByName(body.role_name)) {
    res.status(409).json({ message: `Role '${body.role_name}' already exists` });
    return;
  }

  await createRole(body.role_name, (body.description as string | null) ?? null);
  const role = await findRoleByName(body.role_name);
  res.status(201).json({ role });
};

export const updateRoleHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  const name = req.params.name;
  const body = (req.body ?? {}) as { description?: unknown };

  if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') {
    res.status(400).json({ message: 'description must be a string or null' });
    return;
  }

  const existing = await findRoleByName(name);
  if (!existing) {
    res.status(404).json({ message: 'Role not found' });
    return;
  }

  await updateRole(name, (body.description as string | null) ?? null);
  const role = await findRoleByName(name);
  res.json({ role });
};

export const deleteRoleHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  const name = req.params.name;
  const existing = await findRoleByName(name);
  if (!existing) {
    res.status(404).json({ message: 'Role not found' });
    return;
  }

  const inUse = await countUsersInRole(name);
  if (inUse > 0) {
    res.status(409).json({
      message: `Role '${name}' is assigned to ${inUse} user${inUse === 1 ? '' : 's'}; reassign them before deleting.`,
    });
    return;
  }

  await deleteRole(name);
  res.json({ message: 'Role deleted' });
};
