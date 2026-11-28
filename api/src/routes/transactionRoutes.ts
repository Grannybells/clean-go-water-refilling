import { Router } from 'express';
import {
  closeTransactionHandler,
  collectPaymentHandler,
  getTransactionHandler,
  listTransactionsHandler,
} from '../controllers/transactionController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requireModule('water.transaction.view'),
  asyncHandler(listTransactionsHandler)
);
router.get(
  '/:docno',
  requireModule('water.transaction.view'),
  asyncHandler(getTransactionHandler)
);
router.patch(
  '/:docno/close',
  requireModule('water.transaction.edit'),
  asyncHandler(closeTransactionHandler)
);
router.patch(
  '/:docno/collect',
  requireModule('water.transaction.edit'),
  asyncHandler(collectPaymentHandler)
);

export default router;
