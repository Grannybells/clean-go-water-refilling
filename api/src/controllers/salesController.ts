import { Request, Response } from "express";
import {
  findTransactionByDocno,
  listTransactionDetails,
  listTransactions,
  updateSale,
  type BalanceStatus,
  type UpdateSaleInput,
  type WthStatus,
} from "../models/salesModel";

const VALID_STATUSES: WthStatus[] = ["C", "P", "D"];
const VALID_BAL_STATUSES: BalanceStatus[] = ["PD", "UP"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listSalesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  const branchFilter =
    req.user.role === "owner" ? null : (req.user.contract?.branch_id ?? null);
  if (req.user.role !== "owner" && !branchFilter) {
    res.json({ transactions: [] });
    return;
  }

  const rawFrom = typeof req.query.from === "string" ? req.query.from : "";
  const rawTo = typeof req.query.to === "string" ? req.query.to : "";
  if (rawFrom && !DATE_RE.test(rawFrom)) {
    res.status(400).json({ message: "from must be YYYY-MM-DD" });
    return;
  }
  if (rawTo && !DATE_RE.test(rawTo)) {
    res.status(400).json({ message: "to must be YYYY-MM-DD" });
    return;
  }
  if (rawFrom && rawTo && rawFrom > rawTo) {
    res.status(400).json({ message: "from must be <= to" });
    return;
  }

  const transactions = await listTransactions(
    branchFilter,
    rawFrom || null,
    rawTo || null,
  );
  res.json({ transactions });
};

export const getSalesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  const docno = req.params.docno;
  const header = await findTransactionByDocno(docno);
  if (!header) {
    res.status(404).json({ message: "Transaction not found" });
    return;
  }
  if (
    req.user.role !== "owner" &&
    header.wth_stncode &&
    req.user.contract?.branch_id !== header.wth_stncode
  ) {
    res.status(403).json({ message: "Forbidden: other branch" });
    return;
  }
  const details = await listTransactionDetails(docno);
  res.json({ transaction: { header, details } });
};

export const updateSaleHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  const docno = req.params.docno;
  const existing = await findTransactionByDocno(docno);
  if (!existing) {
    res.status(404).json({ message: "Transaction not found" });
    return;
  }
  if (
    req.user.role !== "owner" &&
    existing.wth_stncode &&
    req.user.contract?.branch_id !== existing.wth_stncode
  ) {
    res.status(403).json({ message: "Forbidden: other branch" });
    return;
  }

  const body = (req.body ?? {}) as {
    status?: unknown;
    balancestatus?: unknown;
  };
  const update: UpdateSaleInput = {};
  if (body.status !== undefined) {
    if (!VALID_STATUSES.includes(body.status as WthStatus)) {
      res.status(400).json({
        message: `status must be one of ${VALID_STATUSES.join(", ")}`,
      });
      return;
    }
    update.status = body.status as WthStatus;
  }
  if (body.balancestatus !== undefined) {
    if (!VALID_BAL_STATUSES.includes(body.balancestatus as BalanceStatus)) {
      res.status(400).json({
        message: `balancestatus must be one of ${VALID_BAL_STATUSES.join(", ")}`,
      });
      return;
    }
    update.balancestatus = body.balancestatus as BalanceStatus;
  }
  if (!update.status && !update.balancestatus) {
    res.status(400).json({ message: "No valid fields to update" });
    return;
  }

  const affected = await updateSale(docno, update);
  if (affected === 0) {
    res.status(404).json({ message: "Transaction not found" });
    return;
  }
  const refreshed = await findTransactionByDocno(docno);
  res.json({ transaction: refreshed });
};
