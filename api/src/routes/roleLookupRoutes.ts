import { Router } from 'express';
import { listRoles } from '../models/roleModel';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const roles = await listRoles();
    res.json({
      roles: roles.map((r) => ({
        role_name: r.role_name,
        description: r.description,
      })),
    });
  })
);

export default router;
