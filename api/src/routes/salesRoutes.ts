import { Router } from 'express';
import {
  createTransactionHandler,
  getTransactionHandler,
  listPendingDeliveriesHandler,
  listPendingPickupsHandler,
  listTransactionsHandler,
  updateSaleHandler,
} from '../controllers/salesController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get('/pickups', requireModule('pickup.view'), asyncHandler(listPendingPickupsHandler));
router.get(
  '/deliveries',
  requireModule('delivery.view'),
  asyncHandler(listPendingDeliveriesHandler)
);
router.get('/', requireModule('water.sales.view'), asyncHandler(listTransactionsHandler));
router.get(
  '/:docno',
  requireModule('water.sales.view'),
  asyncHandler(getTransactionHandler)
);
router.post('/', requireModule('water.pos.create'), asyncHandler(createTransactionHandler));
router.patch('/:docno', requireModule('water.sales.edit'), asyncHandler(updateSaleHandler));

export default router;
