import { useEffect, useEffectEvent, useState, type FormEvent, type ReactNode } from 'react';
import type { AdminSession, ApiKey, AuditAction, AuditEntry, Health, Storage, UsageDay } from '../types.ts';
import { adminApi, SignedOut } from './admin-api.ts';

// Why the last sign-in ended back here, from the ?error= the server adds.
const signInErrors: Record<string, string> = {
  setup: 'Sign-in is not set up on the server yet.',
  expired: 'The sign-in took too long or was interrupted. Please try again.',
  cancelled: 'The sign-in was cancelled.',
  'not-allowed': 'That Google account is not an admin of this site.',
  failed: 'Google sign-in did not work. Please try again.',
};
const actions: Record<AuditAction, string> = {
  signed_in: 'Signed in',
  sign_in_refused: 'Sign-in refused: not an admin',
  signed_out: 'Signed out',
  key_created: 'Created',
  key_revoked: 'Revoked',
};
const setupSteps = [
  'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: an OAuth client from Google Cloud',
  'ADMIN_EMAILS: the Google addresses allowed in, separated by commas',
  'PUBLIC_URL: this site’s address, such as https://rakt-khoj-1.onrender.com',
  'DATABASE_URL and DATABASE_TOKEN: the Turso database',
];

const time = (value: string) => new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const date = (value: string) => new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium' });
const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

export function Admin() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [signInError] = useState(() => signInErrors[new URLSearchParams(location.search).get('error') ?? ''] ?? null);

  useEffect(() => {
    adminApi.session().then(setSession, (error) => setProblem(message(error)));
  }, []);

  const signedOut = () => setSession((current) => current && { ...current, email: null });

  return (
    <div className="admin">
      <header className="admin-header">
        <h1>Rakt Khoj admin</h1>
        {session?.email && (
          <div className="who">
            <span>{session.email}</span>
            <button
              type="button"
              className="secondary"
              onClick={() => adminApi.signOut().then(signedOut, (error) => setProblem(message(error)))}
            >
              Sign out
            </button>
          </div>
        )}
      </header>
      <main>
        {problem && (
          <p className="notice error" role="alert">
            {problem}
          </p>
        )}
        {!session && !problem && <p aria-live="polite">Loading…</p>}
        {session && !session.email && <SignIn session={session} error={signInError} />}
        {session?.email && <Dashboard storage={session.storage} onSignedOut={signedOut} />}
      </main>
    </div>
  );
}

function SignIn({ session, error }: { session: AdminSession; error: string | null }) {
  return (
    <section className="panel sign-in" aria-labelledby="sign-in-title">
      <h2 id="sign-in-title">Sign in</h2>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {session.signInReady ? (
        <>
          <p>Only the admins listed on the server can sign in. Searching the app never needs an account.</p>
          <a className="button" href="/api/auth/login">
            Sign in with Google
          </a>
        </>
      ) : (
        <>
          <p>To turn on sign-in, set these on the server and restart it:</p>
          <ul>
            {setupSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
          <p>The README explains each step.</p>
        </>
      )}
    </section>
  );
}

interface Data {
  health: Health | null;
  keys: ApiKey[];
  usage: UsageDay[];
  audit: AuditEntry[];
}

function Dashboard({ storage, onSignedOut }: { storage: Storage; onSignedOut: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((value) => value + 1);
  const fail = useEffectEvent((error: unknown) =>
    error instanceof SignedOut ? onSignedOut() : setProblem(message(error)),
  );

  useEffect(() => {
    let current = true;
    Promise.all([adminApi.health().catch(() => null), adminApi.keys(), adminApi.usage(), adminApi.audit()]).then(
      ([health, keys, usage, audit]) => {
        if (!current) return;
        setData({ health, keys, usage, audit });
        setProblem(null);
      },
      (error) => current && fail(error),
    );
    return () => {
      current = false;
    };
  }, [version]);

  const handle = (error: unknown) => (error instanceof SignedOut ? onSignedOut() : setProblem(message(error)));
  const names = new Map(data?.keys.map((key) => [key.id, key.name]));

  return (
    <>
      {problem && (
        <p className="notice error" role="alert">
          {problem}
        </p>
      )}
      {storage === 'memory' && (
        <p className="notice warning">
          Storage is in memory only: keys, sessions and the audit log are lost when the server restarts. Set
          DATABASE_URL to keep them.
        </p>
      )}
      {!data && !problem && <p aria-live="polite">Loading…</p>}
      {data && (
        <>
          <Status health={data.health} storage={storage} />
          <section className="panel" aria-labelledby="api-keys-title">
            <h2 id="api-keys-title">API keys</h2>
            <p className="hint">
              Keys let other apps call the public API. It is described at{' '}
              <a href="/api/v1/openapi.json">/api/v1/openapi.json</a>. Each key also has a limit of 60 calls a minute.
            </p>
            <NewKey onCreated={reload} onError={handle} />
            <Keys keys={data.keys} onRevoked={reload} onError={handle} />
          </section>
          <Table
            id="usage"
            title="API calls, last 14 days"
            empty="No API calls yet."
            head={['Day (UTC)', 'Key', 'Calls']}
            rows={data.usage.map((row) => [row.day, names.get(row.keyId) ?? `key ${row.keyId}`, row.count])}
          />
          <Table
            id="audit"
            title="Audit log"
            empty="Nothing recorded yet."
            head={['When', 'Who', 'What', 'Key']}
            rows={data.audit.map((entry) => [
              time(entry.at),
              entry.actor ?? '—',
              actions[entry.action],
              entry.target ?? '',
            ])}
          />
        </>
      )}
    </>
  );
}

function Status({ health, storage }: { health: Health | null; storage: Storage }) {
  const sources = Object.entries(health?.sources ?? {});
  return (
    <section className="panel" aria-labelledby="status-title">
      <h2 id="status-title">Service</h2>
      <dl className="status">
        <div>
          <dt>Groq (understanding requests)</dt>
          <dd>{health ? (health.groq ? 'Key set' : 'No key: demo only') : 'Unknown'}</dd>
        </div>
        <div>
          <dt>Storage</dt>
          <dd>{{ turso: 'Turso', file: 'Local file', memory: 'Memory only' }[storage]}</dd>
        </div>
        {sources.map(([name, state]) => (
          <div key={name}>
            <dt>e-RaktKosh {name}</dt>
            <dd>{state}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function NewKey({ onCreated, onError }: { onCreated: () => void; onError: (error: unknown) => void }) {
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('1000');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const made = await adminApi.createKey(name.trim(), Number(limit));
      setSecret(made.secret);
      setCopied(false);
      setName('');
      onCreated();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="new-key" onSubmit={submit}>
        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required />
        </label>
        <label>
          Calls a day
          <input
            type="number"
            min={1}
            max={100000}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          Create key
        </button>
      </form>
      {secret && (
        <div className="secret" role="status">
          <p>
            <strong>Copy this key now.</strong> It is not stored and will not be shown again.
          </p>
          <code>{secret}</code>
          <button
            type="button"
            className="secondary"
            onClick={() => navigator.clipboard.writeText(secret).then(() => setCopied(true), onError)}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
    </>
  );
}

function Keys({
  keys,
  onRevoked,
  onError,
}: {
  keys: ApiKey[];
  onRevoked: () => void;
  onError: (error: unknown) => void;
}) {
  const revoke = (key: ApiKey) => {
    if (!confirm(`Revoke “${key.name}”? Apps using it stop working at once.`)) return;
    adminApi.revokeKey(key.id).then(onRevoked, onError);
  };
  return (
    <Table
      id="keys"
      title="Keys"
      level={3}
      empty="No keys yet."
      head={['Name', 'Key', 'Calls a day', 'Used today', 'Last used', 'Created', 'Status']}
      rows={keys.map((key) => [
        key.name,
        <code key="prefix">{key.prefix}…</code>,
        key.dailyLimit.toLocaleString('en-IN'),
        key.usedToday.toLocaleString('en-IN'),
        key.lastUsed ?? 'Never',
        `${date(key.createdAt)} by ${key.createdBy}`,
        key.revokedAt ? (
          `Revoked ${date(key.revokedAt)}`
        ) : (
          <button key="revoke" type="button" className="secondary danger" onClick={() => revoke(key)}>
            Revoke <span className="visually-hidden">{key.name}</span>
          </button>
        ),
      ])}
    />
  );
}

function Table({
  id,
  title,
  head,
  rows,
  empty,
  level = 2,
}: {
  id: string;
  title: string;
  head: string[];
  rows: ReactNode[][];
  empty: string;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const table = (
    <>
      <Heading id={`${id}-title`}>{title}</Heading>
      {rows.length ? (
        // Wide tables scroll sideways on small screens, so the region must be reachable by keyboard.
        <div className="table" role="region" aria-labelledby={`${id}-title`} tabIndex={0}>
          <table>
            <thead>
              <tr>
                {head.map((cell) => (
                  <th key={cell} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, column) => (
                    <td key={column}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="hint">{empty}</p>
      )}
    </>
  );
  // The table's own region already carries the heading's name, so the section stays unnamed.
  return level === 2 ? <section className="panel">{table}</section> : table;
}
