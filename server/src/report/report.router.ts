import { Router, type Request, type Response } from 'express';

import { requestBusinessId } from '@/auth/require-session.js';

import { ProfitReportQuerySchema } from 'shared/report.schema';
import { getProfitReport } from './report.service.js';

export const reportRouter = Router();

reportRouter.get('/profit', async (req: Request, res: Response) => {
  const parsed = ProfitReportQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
    return;
  }

  try {
    const report = await getProfitReport(requestBusinessId(req), parsed.data);
    res.status(200).json(report);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to return profit report.' });
  }
});
