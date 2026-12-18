import { Router } from 'express';
import {
  listCustomerRatesHandler,
  listWaterProductsHandler,
} from '../controllers/productWaterController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get('/water', requireModule('water.pos.view'), asyncHandler(listWaterProductsHandler));
router.get(
  '/water/rates',
  requireModule('water.pos.view'),
  asyncHandler(listCustomerRatesHandler)
);

export default router;
