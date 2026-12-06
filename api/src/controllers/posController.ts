import { Request, Response } from 'express';
import {
  createPosTransaction,
  type CreatePosTxnInput,
  type PosPayOption,
  type PosTxnLineInput,
  type PosTxnType,
} from '../models/posModel';
import { hasModule } from '../services/permissions';

const VALID_TYPES: PosTxnType[] = ['WI', 'PU', 'DL'];
const VALID_PAYMENTS: PosPayOption[] = ['CS', 'QR', 'GC', 'CH'];

export const createPosTransHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const body = (req.body ?? {}) as {
    stncode?: unknown;
    cuscode?: unknown;
    type?: unknown;
    payoption?: unknown;
    lines?: unknown;
    paylater?: unknown;
    date?: unknown;
    closed?: unknown;
  };

  let date: string | null = null;
  if (body.date !== undefined && body.date !== null && body.date !== '') {
    if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      res.status(400).json({ message: 'date must be YYYY-MM-DD' });
      return;
    }
    if (!hasModule(req.user.modules, 'water.pos.backdate')) {
      res.status(403).json({ message: "Forbidden: missing module 'water.pos.backdate'" });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (body.date > today) {
      res.status(400).json({ message: 'date cannot be in the future' });
      return;
    }
    date = body.date;
  }

  if (!VALID_TYPES.includes(body.type as PosTxnType)) {
    res.status(400).json({ message: `type must be one of ${VALID_TYPES.join(', ')}` });
    return;
  }
  const paylater = body.paylater === true;
  const hasPay = body.payoption !== null && body.payoption !== undefined;
  if (hasPay && !VALID_PAYMENTS.includes(body.payoption as PosPayOption)) {
    res.status(400).json({
      message: `payoption must be one of ${VALID_PAYMENTS.join(', ')}`,
    });
    return;
  }
  if (body.type === 'WI' && !paylater && !hasPay) {
    res.status(400).json({
      message: 'payoption is required for walk-in transactions',
    });
    return;
  }

  const closed = body.closed === true;
  if (closed) {
    if (!date) {
      res.status(400).json({
        message: 'closed requires a backdated date',
      });
      return;
    }
    if (body.type !== 'PU' && body.type !== 'DL') {
      res.status(400).json({
        message: 'closed applies only to pickup or delivery transactions',
      });
      return;
    }
  }

  const cuscode =
    typeof body.cuscode === 'string' && body.cuscode ? body.cuscode : null;
  if ((body.type === 'PU' || body.type === 'DL') && !cuscode) {
    res.status(400).json({
      message: 'cuscode (selected customer) is required for pickup and delivery',
    });
    return;
  }
  if (paylater && !cuscode) {
    res.status(400).json({
      message: 'cuscode (selected customer) is required for pay-later transactions',
    });
    return;
  }
  if (!Array.isArray(body.lines) || body.lines.length === 0) {
    res.status(400).json({ message: 'lines must be a non-empty array' });
    return;
  }

  const lines: PosTxnLineInput[] = [];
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
      res.status(400).json({ message: 'each line uprice must be a non-negative number' });
      return;
    }
    lines.push({ wr_code: l.wr_code, qty, uprice });
  }

  const totalamt = Number(
    lines.reduce((sum, l) => sum + l.qty * l.uprice, 0).toFixed(2)
  );

  const input: CreatePosTxnInput = {
    stncode: typeof body.stncode === 'string' && body.stncode ? body.stncode : null,
    cuscode,
    type: body.type as PosTxnType,
    payoption: hasPay ? (body.payoption as PosPayOption) : null,
    totalamt,
    userid: req.user.id,
    lines,
    paylater,
    date,
    closed,
  };

  const created = await createPosTransaction(input);
  res.status(201).json({ transaction: created });
};
