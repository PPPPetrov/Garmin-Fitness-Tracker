import { Hono } from 'hono';
import { connect as connectToGarmin, type ConnectResult } from '../garmin/auth.js';

/**
 * Takes the key pasted in the app, and answers whether Garmin accepts it.
 *
 * Write only: nothing here or in /api/status ever gives the key back. A refused key is an answer
 * and not a failed request, so all three outcomes are a 200.
 */
export function keyRoutes(
  connect: (text: string) => Promise<ConnectResult> = connectToGarmin,
): Hono {
  const app = new Hono();

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { key?: unknown } | null;
    const key = body?.key;
    if (typeof key !== 'string' || key === '') return c.json({ error: 'No key was sent.' }, 400);
    return c.json(await connect(key));
  });

  return app;
}
