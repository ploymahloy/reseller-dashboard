import 'dotenv/config';

import { createApp } from './app.js';
import { startSalesPoller } from './marketplace/sales.poller.js';

const port = Number(process.env['PORT'] ?? 3000);
const app = createApp();
if (process.env['SALES_POLLER'] !== '0') startSalesPoller();

app.listen(port, () => {
  console.log(`Listening on port ${port}`);
});
