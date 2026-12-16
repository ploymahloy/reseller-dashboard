import 'dotenv/config';

import { createApp } from './app.js';
import { startSalesPoller } from './marketplace/sales.poller.js';

const port = 3000;
const app = createApp();
startSalesPoller();

app.listen(port, () => {
  console.log(`Listening on port ${port}`);
});
