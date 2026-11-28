import { Request, Response } from 'express';
import { listSoaCustomers, listSoaTransactions } from '../models/soaModel';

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
