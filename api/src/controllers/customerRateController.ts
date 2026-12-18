import { Request, Response } from 'express';
import {
  customerCodeExists,
  existingProductCodes,
  listCustomerRateRows,
  saveCustomerRates,
  type CustomerRateInput,
} from '../models/customerRateModel';

const MAX_PRICE = 1_000_000;

/** null/undefined/'' → null; otherwise a positive amount rounded to cents. */
const parsePrice = (value: unknown): number | null | 'invalid' => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n >= MAX_PRICE) return 'invalid';
  return Math.round(n * 100) / 100;
};

export const listCustomerRatesHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  const cuscode = String(req.params.cuscode ?? '').trim();
  if (!(await customerCodeExists(cuscode))) {
    res.status(404).json({ message: `Customer '${cuscode}' not found` });
    return;
  }
  const rates = await listCustomerRateRows(cuscode);
  res.json({ rates });
};

export const saveCustomerRatesHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  const cuscode = String(req.params.cuscode ?? '').trim();
  if (!(await customerCodeExists(cuscode))) {
    res.status(404).json({ message: `Customer '${cuscode}' not found` });
    return;
  }

  const body = (req.body ?? {}) as { rates?: unknown };
  if (!Array.isArray(body.rates)) {
    res.status(400).json({ message: 'rates must be an array' });
    return;
  }

  const inputs: CustomerRateInput[] = [];
  const seen = new Set<string>();
  for (const raw of body.rates) {
    const r = (raw ?? {}) as {
      wr_code?: unknown;
      pup_uprice?: unknown;
      del_uprice?: unknown;
    };
    if (typeof r.wr_code !== 'string' || !r.wr_code.trim()) {
      res.status(400).json({ message: 'each rate needs a wr_code string' });
      return;
    }
    const wr_code = r.wr_code.trim();
    if (seen.has(wr_code)) {
      res.status(400).json({ message: `duplicate wr_code '${wr_code}'` });
      return;
    }
    seen.add(wr_code);
    const pup = parsePrice(r.pup_uprice);
    const del = parsePrice(r.del_uprice);
    if (pup === 'invalid' || del === 'invalid') {
      res.status(400).json({
        message: `rates for '${wr_code}' must be blank or a positive amount`,
      });
      return;
    }
    inputs.push({ wr_code, pup_uprice: pup, del_uprice: del });
  }

  const known = await existingProductCodes(inputs.map((i) => i.wr_code));
  const unknown = inputs.find((i) => !known.has(i.wr_code));
  if (unknown) {
    res.status(404).json({ message: `Product '${unknown.wr_code}' not found` });
    return;
  }

  await saveCustomerRates(cuscode, inputs, req.user.id);
  const rates = await listCustomerRateRows(cuscode);
  res.json({ rates });
};
