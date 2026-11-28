import { Router } from 'express';
import {
  closeDeliveryHandler,
  closePickupHandler,
  collectPaymentHandler,
  getTransactionHandler,
  listTodayTransactionsHandler,
} from '../controllers/salesController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requireModule('water.transaction.view'),
  asyncHandler(listTodayTransactionsHandler)
);
router.get(
  '/:docno',
  requireModule('water.transaction.view'),
  asyncHandler(getTransactionHandler)
);
router.patch(
  '/:docno/close-pickup',
  requireModule('water.transaction.edit'),
  asyncHandler(closePickupHandler)
);
router.patch(
  '/:docno/close-delivery',
  requireModule('water.transaction.edit'),
  asyncHandler(closeDeliveryHandler)
);
router.patch(
  '/:docno/collect',
  requireModule('water.transaction.edit'),
  asyncHandler(collectPaymentHandler)
);

export default router;
