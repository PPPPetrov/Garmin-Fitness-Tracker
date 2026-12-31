import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { connectKey, type Status } from '../api';
import {
  connectProblem,
  expiredText,
  importStage,
  KEY_PAGE,
  type SetupScreen,
} from '../setup';

/**
 * The screen in front of the app: the Garmin key when there is none that works, and the first
 * import until its rides are in.
 */
export function Setup({
  screen,
  status,
  stopped,
  onConnected,
  onGoOn,
  onClose,
}: {
  screen: SetupScreen;
  status: Status;
  /** The server went away in the middle of the import. */
  stopped: boolean;
  /** Garmin accepted a key. */
  onConnected: () => void;
  onGoOn: () => void;
  onClose: () => void;
}) {
  const seeRides = status.coverage.total > 0 && (
    <button className="btn-quiet" type="button" onClick={onClose}>
      See my rides
    </button>
  );

  return (
    <section className="card setup" key={screen}>
      {screen === 'connect' && (
        <>
          <h1>Connect your Garmin</h1>
          <p className="setup-lead">
            The app reads your rides with a key that only you have. It stays on this computer.
          </p>
          <KeyForm linkText="Make a key at Garmin" onConnected={onConnected}>
            {seeRides}
          </KeyForm>
        </>
      )}
      {screen === 'expired' && (
        <>
          <h1>Garmin no longer accepts your key</h1>
          <p className="setup-lead">
            {expiredText({ rides: status.coverage.total, whole: status.syncedOn != null })}
          </p>
          <KeyForm linkText="Make a new key at Garmin" onConnected={onConnected}>
            {seeRides}
          </KeyForm>
        </>
      )}
      {screen === 'importing' && <Importing progress={status.progress} stopped={stopped} />}
      {screen === 'unfinished' && (
        <>
          <h1>The first import is not finished</h1>
          <p className="setup-lead">
            What has come in is kept, and it goes on from there. If it stops again, check the internet
            connection.
          </p>
          <div className="setup-actions">
            <button className="btn" type="button" onClick={onGoOn}>
              Go on
            </button>
            {seeRides}
          </div>
        </>
      )}
    </section>
  );
}

function KeyForm({
  linkText,
  onConnected,
  children,
}: {
  linkText: string;
  onConnected: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (asking) return;
    const key = field.current?.value ?? '';
    if (key.trim() === '') {
      setProblem('Paste the key first.');
      field.current?.focus();
      return;
    }
    setAsking(true);
    setProblem(null);
    const answer = await connectKey(key).catch(() => null);
    if (answer?.result === 'accepted') {
      /* Still asking, as far as this form knows: the next status takes it off the screen. */
      onConnected();
      return;
    }
    setAsking(false);
    setProblem(
      answer
        ? connectProblem(answer)
        : 'Something went wrong in the app. The terminal says what, or start it again with npm run dev.',
    );
    field.current?.select();
  }

  return (
    <form onSubmit={submit}>
      <ol className="setup-steps">
        <li>
          <a href={KEY_PAGE} target="_blank" rel="noreferrer">
            {linkText}
          </a>
          <p>Garmin shows it only once, so copy it right away.</p>
        </li>
        <li>
          <label htmlFor={id}>Paste it here</label>
          <input
            ref={field}
            id={id}
            className="field"
            type="password"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${id}-problem`}
            onChange={() => setProblem(null)}
          />
          <p className="setup-problem" id={`${id}-problem`} role="alert">
            {problem}
          </p>
        </li>
      </ol>
      <div className="setup-actions">
        <button className="btn" type="submit" disabled={asking}>
          {asking ? 'Asking Garmin…' : 'Connect'}
        </button>
        {children}
      </div>
    </form>
  );
}

function Importing({ progress, stopped }: { progress: Status['progress']; stopped: boolean }) {
  const { title, share, wait } = importStage(progress);
  if (stopped) {
    return (
      <>
        <h1>The app has stopped</h1>
        <p className="setup-lead">
          What has come in is kept. Start the app again with <code>npm run dev</code>, and leave the
          terminal open.
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="fig">{title}</h1>
      <p className="setup-lead">
        Garmin limits how fast this can go, so a few hundred rides take several minutes. Keep the
        app running.
      </p>
      <div
        className="setup-bar"
        role="progressbar"
        aria-label="Rides imported"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share == null ? undefined : Math.round(share * 100)}
      >
        <div style={{ width: `${(share ?? 0) * 100}%` }} />
      </div>
      <p className="setup-wait fig">{wait}</p>
    </>
  );
}
