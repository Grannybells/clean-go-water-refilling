import { Router } from 'express';
import { createPosTransHandler } from '../controllers/posController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.post('/', requireModule('water.pos.create'), asyncHandler(createPosTransHandler));

export default router;
