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

/**
 * Lets in a request that can change something only from a page of this computer, or from no page.
 *
 * A page of any site can send a plain POST straight to 127.0.0.1. It cannot read the answer, but the
 * sync has started by then. The browser names the page's site in `Origin`, or says "null" when the
 * page hides it; curl sends none. The port is left out: the interface has another one than the API.
 *
 * Not `hono/csrf`: that refuses curl, and lets through anything not sent as a form.
 */
export const ownWritesOnly: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header('origin');
  const reads = c.req.method === 'GET' || c.req.method === 'HEAD';
  if (!reads && origin !== undefined && !isOwnOrigin(origin)) {
    return c.json({ error: 'Only a page opened from this computer can change anything here.' }, 403);
  }
  await next();
};

function isOwnOrigin(origin: string): boolean {
  return URL.canParse(origin) && OWN_NAMES.includes(new URL(origin).hostname);
}
