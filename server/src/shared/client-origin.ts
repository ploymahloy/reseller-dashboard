export const DEFAULT_CLIENT_ORIGIN = 'http://localhost:5173';

export const clientOrigin = () => process.env['CLIENT_ORIGIN'] ?? DEFAULT_CLIENT_ORIGIN;
