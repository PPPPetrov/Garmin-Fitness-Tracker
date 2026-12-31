import type { MiddlewareHandler } from 'hono';

/** The names a browser on this computer reaches the app by. */
const OWN_NAMES = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Lets in only a request that came by one of this computer's own names.
 *
 * Listening on loopback keeps other computers out, but not a web page open on this one: a site can
 * point its own name at 127.0.0.1 (DNS rebinding) and the browser then takes the app for a part of
 * that site. The name in the request is still the site's, and that gives it away.
 */
export const ownNamesOnly: MiddlewareHandler = async (c, next) => {
  if (!OWN_NAMES.includes(new URL(c.req.url).hostname)) {
    return c.json({ error: 'This app is only for this computer. Open it as localhost.' }, 403);
  }
  await next();
};
