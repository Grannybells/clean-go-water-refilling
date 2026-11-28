import { Router } from "express";
import {
  getSalesHandler,
  listSalesHandler,
  updateSaleHandler,
} from "../controllers/salesController";
import { authenticate, requireModule } from "../middleware/auth";
import { asyncHandler } from "../middleware/asyncHandler";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  requireModule("water.sales.view"),
  asyncHandler(listSalesHandler),
);
router.get(
  "/:docno",
  requireModule("water.sales.view"),
  asyncHandler(getSalesHandler),
);
router.patch(
  "/:docno",
  requireModule("water.sales.edit"),
  asyncHandler(updateSaleHandler),
);

export default router;
