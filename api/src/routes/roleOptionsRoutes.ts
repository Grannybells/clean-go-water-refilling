import { Router } from 'express';
import { listRoleOptionsHandler } from '../controllers/roleController';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get('/', asyncHandler(listRoleOptionsHandler));

export default router;
