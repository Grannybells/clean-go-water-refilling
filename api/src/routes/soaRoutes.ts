import { Router } from 'express';
import {
  listSoaCustomersHandler,
  listSoaTransactionsHandler,
} from '../controllers/soaController';
import { getTransactionHandler } from '../controllers/salesController';
import { authenticate, requireModule } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requireModule('water.soa.view'),
  asyncHandler(listSoaCustomersHandler)
);
router.get(
  '/txn/:docno',
  requireModule('water.soa.view'),
  asyncHandler(getTransactionHandler)
);
router.get(
  '/:cuscode',
  requireModule('water.soa.view'),
  asyncHandler(listSoaTransactionsHandler)
);

export default router;
