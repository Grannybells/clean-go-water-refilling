import { Request, Response } from 'express';
import { listCustomerRates } from '../models/customerRateModel';
import { listWaterProducts } from '../models/productWaterModel';

export const listWaterProductsHandler = async (
  _req: Request,
  res: Response
): Promise<void> => {
  const products = await listWaterProducts();
  res.json({ products });
};

export const listCustomerRatesHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  const cuscode = typeof req.query.cuscode === 'string' ? req.query.cuscode.trim() : '';
  if (!cuscode) {
    res.status(400).json({ message: 'cuscode is required' });
    return;
  }
  const rates = await listCustomerRates(cuscode);
  res.json({ rates });
};
