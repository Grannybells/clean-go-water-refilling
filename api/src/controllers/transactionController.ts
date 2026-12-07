import { Request, Response } from 'express';
import {
  closeTransaction,
  collectPayment,
  deleteTransaction,
  editTransaction,
  findTransactionByDocno,
  listDetailsInRange,
  listTransactionDetails,
  listTransactions,
  type CloseLineUpdate,
  type EditLineInput,
  type EditTxnInput,
  type PayOption,
  type TxnType,
} from '../models/transactionModel';
import { hasModule } from '../services/permissions';

const VALID_PAYMENTS: PayOption[] = ['CS', 'QR', 'GC', 'CH'];
const VALID_TYPES: TxnType[] = ['WI', 'PU', 'DL'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listTransactionsHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const branchFilter =
    req.user.role === 'owner' ? null : req.user.contract?.branch_id ?? null;
  if (req.user.role !== 'owner' && !branchFilter) {
    res.json({ transactions: [] });
    return;
  }

  const transactions = await listTransactions(branchFilter);
  res.json({ transactions });
};

// GET /api/transactions/details?from=YYYY-MM-DD&to=YYYY-MM-DD
// Line items for the shift report. Omit from/to for all dates.
export const listDetailsHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const branchFilter =
    req.user.role === 'owner' ? null : req.user.contract?.branch_id ?? null;
  if (req.user.role !== 'owner' && !branchFilter) {
    res.json({ details: [] });
    return;
  }

  const from = typeof req.query.from === 'string' ? req.query.from : null;
  const to = typeof req.query.to === 'string' ? req.query.to : null;
  if ((from || to) && !(from && to && DATE_RE.test(from) && DATE_RE.test(to))) {
    res.status(400).json({ message: 'from and to must both be YYYY-MM-DD' });
    return;
  }
  if (from && to && from > to) {
    res.status(400).json({ message: 'from must not be after to' });
    return;
  }

  const details = await listDetailsInRange(branchFilter, from, to);
  res.json({ details });
};

export const getTransactionHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const docno = req.params.docno;
  const header = await findTransactionByDocno(docno);
  if (!header) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }
  if (
    req.user.role !== 'owner' &&
    header.wth_stncode &&
    req.user.contract?.branch_id !== header.wth_stncode
  ) {
    res.status(403).json({ message: 'Forbidden: other branch' });
    return;
  }
  const details = await listTransactionDetails(docno);
  res.json({ transaction: { header, details } });
};

export const closeTransactionHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const docno = req.params.docno;
  const existing = await findTransactionByDocno(docno);
  if (!existing) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }
  if (
    req.user.role !== 'owner' &&
    existing.wth_stncode &&
    req.user.contract?.branch_id !== existing.wth_stncode
  ) {
    res.status(403).json({ message: 'Forbidden: other branch' });
    return;
  }

  const raw = (req.body?.lines as unknown[]) ?? [];
  const updates: CloseLineUpdate[] = [];
  for (const r of raw) {
    const line = r as { seqno?: unknown; qtypickup?: unknown };
    const seqno = Number(line.seqno);
    if (!Number.isInteger(seqno) || seqno <= 0) continue;
    if (line.qtypickup === null || line.qtypickup === undefined || line.qtypickup === '') {
      updates.push({ seqno, qtypickup: null });
      continue;
    }
    const n = Number(line.qtypickup);
    if (!Number.isFinite(n) || n < 0) continue;
    updates.push({ seqno, qtypickup: Math.floor(n) });
  }

  const result = await closeTransaction(docno, updates);
  if (!result.ok) {
    if (result.reason === 'not_found') {
      res.status(404).json({ message: 'Transaction not found' });
      return;
    }
    if (result.reason === 'invalid_type') {
      res.status(400).json({ message: 'Only pickup or delivery transactions can be closed here' });
      return;
    }
    res.status(409).json({ message: 'Transaction was already closed' });
    return;
  }

  const refreshed = await findTransactionByDocno(docno);
  res.json({ transaction: refreshed });
};

export const collectPaymentHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const docno = req.params.docno;
  const existing = await findTransactionByDocno(docno);
  if (!existing) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }
  if (
    req.user.role !== 'owner' &&
    existing.wth_stncode &&
    req.user.contract?.branch_id !== existing.wth_stncode
  ) {
    res.status(403).json({ message: 'Forbidden: other branch' });
    return;
  }

  const raw = (req.body ?? {}) as { amount?: unknown; payoption?: unknown };
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ message: 'amount must be a positive number' });
    return;
  }
  const rounded = Number(amount.toFixed(2));

  let payoption: PayOption | null = null;
  if (raw.payoption !== undefined && raw.payoption !== null && raw.payoption !== '') {
    if (!VALID_PAYMENTS.includes(raw.payoption as PayOption)) {
      res.status(400).json({
        message: `payoption must be one of ${VALID_PAYMENTS.join(', ')}`,
      });
      return;
    }
    payoption = raw.payoption as PayOption;
  }

  const result = await collectPayment(docno, rounded, payoption);
  if (!result.ok) {
    if (result.reason === 'not_found') {
      res.status(404).json({ message: 'Transaction not found' });
      return;
    }
    if (result.reason === 'already_paid') {
      res.status(409).json({ message: 'Transaction is already fully paid' });
      return;
    }
    res.status(400).json({
      message: `amount exceeds outstanding balance (${result.currentBalance ?? 0})`,
    });
    return;
  }

  const refreshed = await findTransactionByDocno(docno);
  res.json({ transaction: refreshed, collected: rounded });
};

export const editTransactionHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const docno = req.params.docno;
  const existing = await findTransactionByDocno(docno);
  if (!existing) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }
  if (
    req.user.role !== 'owner' &&
    existing.wth_stncode &&
    req.user.contract?.branch_id !== existing.wth_stncode
  ) {
    res.status(403).json({ message: 'Forbidden: other branch' });
    return;
  }

  const body = (req.body ?? {}) as {
    cuscode?: unknown;
    type?: unknown;
    payoption?: unknown;
    date?: unknown;
    lines?: unknown;
  };

  const input: EditTxnInput = { lines: [] };

  if (body.cuscode !== undefined) {
    input.cuscode =
      typeof body.cuscode === 'string' && body.cuscode ? body.cuscode : null;
  }
  if (body.type !== undefined) {
    if (!VALID_TYPES.includes(body.type as TxnType)) {
      res.status(400).json({
        message: `type must be one of ${VALID_TYPES.join(', ')}`,
      });
      return;
    }
    input.type = body.type as TxnType;
  }
  if (body.payoption !== undefined) {
    if (body.payoption === null || body.payoption === '') {
      input.payoption = null;
    } else if (VALID_PAYMENTS.includes(body.payoption as PayOption)) {
      input.payoption = body.payoption as PayOption;
    } else {
      res.status(400).json({
        message: `payoption must be one of ${VALID_PAYMENTS.join(', ')}`,
      });
      return;
    }
  }
  if (body.date !== undefined && body.date !== null && body.date !== '') {
    if (typeof body.date !== 'string' || !DATE_RE.test(body.date)) {
      res.status(400).json({ message: 'date must be YYYY-MM-DD' });
      return;
    }
    if (!hasModule(req.user.modules, 'water.transaction.backdate')) {
      res.status(403).json({
        message: "Forbidden: missing module 'water.transaction.backdate'",
      });
      return;
    }
    input.date = body.date;
  }

  if (!Array.isArray(body.lines) || body.lines.length === 0) {
    res.status(400).json({ message: 'lines must be a non-empty array' });
    return;
  }
  const lines: EditLineInput[] = [];
  for (const raw of body.lines) {
    const l = raw as { wr_code?: unknown; qty?: unknown; uprice?: unknown };
    if (typeof l.wr_code !== 'string' || l.wr_code.length === 0) {
      res.status(400).json({ message: 'each line needs a wr_code string' });
      return;
    }
    const qty = Number(l.qty);
    const uprice = Number(l.uprice);
    if (!Number.isInteger(qty) || qty <= 0) {
      res.status(400).json({ message: 'each line qty must be a positive integer' });
      return;
    }
    if (!Number.isFinite(uprice) || uprice < 0) {
      res.status(400).json({
        message: 'each line uprice must be a non-negative number',
      });
      return;
    }
    lines.push({ wr_code: l.wr_code, qty, uprice });
  }
  input.lines = lines;

  const result = await editTransaction(docno, input);
  if (!result.ok) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }

  const refreshed = await findTransactionByDocno(docno);
  const details = await listTransactionDetails(docno);
  res.json({ transaction: { header: refreshed, details } });
};

export const deleteTransactionHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const docno = req.params.docno;
  const existing = await findTransactionByDocno(docno);
  if (!existing) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }
  if (
    req.user.role !== 'owner' &&
    existing.wth_stncode &&
    req.user.contract?.branch_id !== existing.wth_stncode
  ) {
    res.status(403).json({ message: 'Forbidden: other branch' });
    return;
  }

  const result = await deleteTransaction(docno);
  if (!result.ok) {
    res.status(404).json({ message: 'Transaction not found' });
    return;
  }
  res.json({ ok: true, deletedDetails: result.deletedDetails });
};
