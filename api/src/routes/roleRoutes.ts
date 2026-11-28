import { Router } from 'express';
import {
  createRoleHandler,
  deleteRoleHandler,
  listRolesHandler,
  updateRoleHandler,
} from '../controllers/roleController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get('/', requireModule('settings.roles.view'), asyncHandler(listRolesHandler));
router.post('/', requireModule('settings.roles.create'), asyncHandler(createRoleHandler));
router.patch(
  '/:name',
  requireModule('settings.roles.edit'),
  asyncHandler(updateRoleHandler)
);
router.delete(
  '/:name',
  requireModule('settings.roles.delete'),
  asyncHandler(deleteRoleHandler)
);

export default router;
