import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { requestBusinessId } from '@/auth/require-session.js';
import {
  API_CONNECTION_PLATFORMS,
  disconnectMarketplace,
  getConnection,
  listConnections,
  toMarketplaceView,
  updateConnectionSettings,
  type ApiConnectionPlatform
} from './connection.service.js';
import { ConnectionSettingsSchema } from './marketplace.schema.js';
import {
  acceptWhatnotToken,
  ebayAuthorizeUrl,
  ebayConfigFromEnv,
  etsyAuthorizeUrl,
  etsyConfigFromEnv,
  exchangeEbayCode,
  exchangeEtsyCode,
  takeState
} from './oauth.js';

const clientOrigin = () => process.env['CLIENT_ORIGIN'] ?? 'http://localhost:5173';

const isPlatform = (value: string): value is ApiConnectionPlatform =>
  (API_CONNECTION_PLATFORMS as readonly string[]).includes(value);

export const marketplaceRouter = Router();

marketplaceRouter.get('/', async (req: Request, res: Response) => {
  const connections = await listConnections(requestBusinessId(req));
  res.status(200).json({
    connections: API_CONNECTION_PLATFORMS.map((platform) =>
      toMarketplaceView(connections.find((connection) => connection.platform === platform) ?? null, platform)
    )
  });
});

marketplaceRouter.get('/ebay/start', (req: Request, res: Response) => {
  const config = ebayConfigFromEnv();
  if (!config) {
    res.status(400).json({ error: 'eBay app credentials are not configured.' });
    return;
  }
  res.status(200).json({ url: ebayAuthorizeUrl(config, requestBusinessId(req)) });
});

marketplaceRouter.get('/ebay/callback', async (req: Request, res: Response) => {
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : '';
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : '';
  const config = ebayConfigFromEnv();
  const saved = takeState(state, 'ebay');
  if (!config || !saved || code === '') {
    res.status(400).send('eBay connection failed.');
    return;
  }
  try {
    await exchangeEbayCode(saved.business_id, config, code);
    res.redirect(`${clientOrigin()}/listings`);
  } catch (error) {
    console.error(error);
    res.status(400).send('eBay rejected the authorization code.');
  }
});

marketplaceRouter.get('/etsy/start', (req: Request, res: Response) => {
  const config = etsyConfigFromEnv();
  if (!config) {
    res.status(400).json({ error: 'Etsy app credentials are not configured.' });
    return;
  }
  res.status(200).json({ url: etsyAuthorizeUrl(config, requestBusinessId(req)) });
});

marketplaceRouter.get('/etsy/callback', async (req: Request, res: Response) => {
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : '';
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : '';
  const config = etsyConfigFromEnv();
  const saved = takeState(state, 'etsy');
  if (!config || !saved?.verifier || code === '') {
    res.status(400).send('Etsy connection failed.');
    return;
  }
  try {
    await exchangeEtsyCode(saved.business_id, config, code, saved.verifier);
    res.redirect(`${clientOrigin()}/listings`);
  } catch (error) {
    console.error(error);
    res.status(400).send('Etsy rejected the authorization code.');
  }
});

marketplaceRouter.post('/whatnot', async (req: Request, res: Response) => {
  const token = z.object({ token: z.string().trim().min(1) }).safeParse(req.body);
  if (!token.success) {
    res.status(400).json({ error: 'Token is required.' });
    return;
  }
  try {
    const businessId = requestBusinessId(req);
    await acceptWhatnotToken(businessId, token.data.token);
    const connection = await getConnection(businessId, 'whatnot');
    res.status(200).json(toMarketplaceView(connection, 'whatnot'));
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Whatnot rejected that token.' });
  }
});

marketplaceRouter.patch('/:platform/settings', async (req: Request, res: Response) => {
  const platform = typeof req.params['platform'] === 'string' ? req.params['platform'] : '';
  if (!isPlatform(platform)) {
    res.status(404).json({ error: 'Unknown marketplace.' });
    return;
  }
  const parsed = ConnectionSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings', issues: parsed.error.issues });
    return;
  }
  try {
    const connection = await updateConnectionSettings(requestBusinessId(req), platform, parsed.data);
    res.status(200).json(toMarketplaceView(connection, platform));
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Marketplace is not connected.' });
  }
});

marketplaceRouter.delete('/:platform', async (req: Request, res: Response) => {
  const platform = typeof req.params['platform'] === 'string' ? req.params['platform'] : '';
  if (!isPlatform(platform)) {
    res.status(404).json({ error: 'Unknown marketplace.' });
    return;
  }
  await disconnectMarketplace(requestBusinessId(req), platform);
  res.status(200).json(toMarketplaceView(null, platform));
});
