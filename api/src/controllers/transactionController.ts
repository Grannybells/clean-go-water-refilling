import { Request, Response } from 'express';
import {
  closeTransaction,
  collectPayment,
  findTransactionByDocno,
  listTransactionDetails,
  listTransactions,
  type CloseLineUpdate,
  type PayOption,
} from '../models/transactionModel';
import { hasModule } from '../services/permissions';

const VALID_PAYMENTS: PayOption[] = ['CS', 'QR', 'GC', 'CR'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const todayUtcISO = (): string => new Date().toISOString().slice(0, 10);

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

  const today = todayUtcISO();
  const rawFrom = typeof req.query.from === 'string' ? req.query.from : '';
  const rawTo = typeof req.query.to === 'string' ? req.query.to : '';
  if (rawFrom && !DATE_RE.test(rawFrom)) {
    res.status(400).json({ message: 'from must be YYYY-MM-DD' });
    return;
  }
  if (rawTo && !DATE_RE.test(rawTo)) {
    res.status(400).json({ message: 'to must be YYYY-MM-DD' });
    return;
  }
  const from = rawFrom || today;
  const to = rawTo || today;
  if (from > to) {
    res.status(400).json({ message: 'from must be <= to' });
    return;
  }
  if (
    (from !== today || to !== today) &&
    !hasModule(req.user.modules, 'water.transaction.backdate')
  ) {
    res.status(403).json({
      message: "Forbidden: missing module 'water.transaction.backdate'",
    });
    return;
  }

  const transactions = await listTransactions(branchFilter, from, to);
  res.json({ transactions });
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
