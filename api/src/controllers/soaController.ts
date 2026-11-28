import { Request, Response } from 'express';
import {
  findSoaTransactionByDocno,
  listSoaCustomers,
  listSoaTransactionDetails,
  listSoaTransactions,
} from '../models/soaModel';

export const listSoaCustomersHandler = async (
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
    res.json({ customers: [] });
    return;
  }
  const customers = await listSoaCustomers(branchFilter);
  res.json({ customers });
};

export const listSoaTransactionsHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const cusCode = req.params.cuscode;
  if (!cusCode) {
    res.status(400).json({ message: 'cuscode is required' });
    return;
  }
  const branchFilter =
    req.user.role === 'owner' ? null : req.user.contract?.branch_id ?? null;
  if (req.user.role !== 'owner' && !branchFilter) {
    res.json({ transactions: [] });
    return;
  }
  const transactions = await listSoaTransactions(cusCode, branchFilter);
  res.json({ transactions });
};

export const getSoaTransactionHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const docno = req.params.docno;
  const header = await findSoaTransactionByDocno(docno);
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
  const details = await listSoaTransactionDetails(docno);
  res.json({ transaction: { header, details } });
};
