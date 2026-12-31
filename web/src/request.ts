/** The command that starts the app, as the README gives it. */
export const START_COMMAND = 'npm run dev';

/** Nothing answered. */
export const APP_STOPPED = `The app may have stopped. Start it again with ${START_COMMAND}.`;

/** Something answered that it had failed, which starting the app again may not mend. */
export const APP_FAILED = `Something went wrong in the app. The terminal says what, or start it again with ${START_COMMAND}.`;

/**
 * `fetch`, except that whatever goes wrong is one sentence the rider can act on.
 *
 * The server writes its own sentence when the fault is in what was asked. Everything else is an app
 * that has stopped or failed, and a status code would say less than where to look.
 */
export async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init).catch(() => null);
  if (!response) throw new Error(APP_STOPPED);
  if (response.ok) return response;
  throw new Error((response.status < 500 && (await ownSentence(response))) || APP_FAILED);
}

async function ownSentence(response: Response): Promise<string | undefined> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error;
}
