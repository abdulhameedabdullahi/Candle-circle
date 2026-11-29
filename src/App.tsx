import { useCallback, useEffect, useRef, useState } from 'react';
import './theme/theme.css';
import './theme/base.css';
import { currentRoundIndex, newLedger, type Circle, type Ledger } from './domain/circle';
import { GENERIC_ERROR_TEXT, restoreErrorText } from './domain-ui/messages';
import { persist, type SaveStatus } from './domain-ui/saving';
import { backupFileName } from './domain-ui/slug';
import { buildCircleSummary } from './domain-ui/summary';
import { COPIED_TEXT, MANUAL_SHARE_TEXT, deliverShare, type ShareEnv } from './domain-ui/share';
import {
  backupToJson,
  exportBackup,
  listCircles,
  loadCircle,
  loadLedger,
  parseBackup,
  restoreBackup,
} from './storage';
import { RecordPaymentForm } from './components/RecordPaymentForm';
import { PayoutPanel } from './components/PayoutPanel';
import { CircleScreen } from './components/CircleScreen';
import { CircleList, type CircleRow } from './components/CircleList';
import { CreateCircleForm } from './components/CreateCircleForm';
import { Footer } from './components/Footer';
import { StatusArea } from './components/StatusArea';

/** Everything that needs a clock, an id or randomness comes in through here. */
export type AppEnv = {
  newId(): string;
  now(): string;
  /** `count` numbers, each in [0, 1). */
  randoms(count: number): number[];
  /** Hands a text file to the user. Optional so tests can leave it out; the default is used then. */
  download?(fileName: string, text: string): void;
  /** How to share the status text. Optional so tests can leave it out; the default is used then. */
  share?: ShareEnv;
};

/** Default share environment, built from the browser. */
export function defaultShareEnv(): ShareEnv {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const env: ShareEnv = {
    online: nav?.onLine ?? false,
    openUrl: (url) => {
      window.open(url, '_blank', 'noopener');
    },
  };
  if (nav && typeof nav.share === 'function') env.share = (data) => nav.share(data);
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    env.copy = (text) => nav.clipboard.writeText(text);
  }
  return env;
}

/** Default download: a Blob, an object URL and a temporary link click. */
export function defaultDownload(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export type Screen = 'list' | 'create' | 'circle';

export const defaultEnv: AppEnv = {
  newId: () => crypto.randomUUID(),
  now: () => new Date().toISOString(),
  randoms: (count) => {
    const values = crypto.getRandomValues(new Uint32Array(count));
    return Array.from(values, (v) => v / 2 ** 32);
  },
  download: defaultDownload,
};

type OpenCircle = { circle: Circle; ledger: Ledger; stored: boolean };

export type AppProps = { env?: AppEnv };

export function App({ env = defaultEnv }: AppProps) {
  const [screen, setScreen] = useState<Screen>('list');
  const [notice, setNotice] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);
  const [rows, setRows] = useState<CircleRow[]>([]);
  const [listVersion, setListVersion] = useState(0);
  const [openName, setOpenName] = useState('');
  const [manualText, setManualText] = useState<string | null>(null);
  const [open, setOpenState] = useState<OpenCircle | null>(null);
  /** Mirrors open so async saves and Try again always see the latest state. */
  const openRef = useRef<OpenCircle | null>(null);
  const setOpen = (next: OpenCircle | null) => {
    openRef.current = next;
    setOpenState(next);
  };

  /** Saves the open circle. State is already updated, so a failed save keeps the change on screen. */
  const save = useCallback(async () => {
    const current = openRef.current;
    if (current === null) return;
    const status = await persist(current.circle, current.ledger, current.stored);
    if (status === 'saved') {
      const latest = openRef.current;
      if (latest !== null && latest.circle.id === current.circle.id && !latest.stored) {
        openRef.current = { ...latest, stored: true };
        setOpenState(openRef.current);
      }
    }
    setSaveStatus(status);
  }, []);

  const ledgerChanged = (ledger: Ledger) => {
    const current = openRef.current;
    if (current === null) return;
    setOpen({ ...current, ledger });
    void save();
  };

  // Load the list each time the list screen shows. All ledgers fetched in parallel.
  useEffect(() => {
    if (screen !== 'list') return;
    let cancelled = false;
    void (async () => {
      const listed = await listCircles();
      if (cancelled) return;
      if (!listed.ok) {
        if (listed.error.code === 'STORAGE_UNAVAILABLE') setSaveStatus('unavailable');
        setRows([]);
        return;
      }
      const ledgerResults = await Promise.all(
        listed.value.circles.map((c) => loadLedger(c.id)),
      );
      if (cancelled) return;
      const next: CircleRow[] = listed.value.circles.map((circle, i) => {
        const loaded = ledgerResults[i]!;
        const ledger = loaded.ok ? loaded.value : newLedger(circle.id);
        const total = circle.members.length;
        const current = currentRoundIndex(circle, ledger);
        return {
          id: circle.id,
          name: circle.name,
          round: current === null ? total : current + 1,
          total,
          complete: current === null,
        };
      });
      if (!cancelled) setRows(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, listVersion]);

  const saveBackup = () => {
    if (open === null) return;
    const text = backupToJson(exportBackup(open.circle, open.ledger));
    (env.download ?? defaultDownload)(backupFileName(open.circle.name), text);
  };

  const shareStatus = async () => {
    if (open === null) return;
    const total = open.circle.members.length;
    const current = currentRoundIndex(open.circle, open.ledger) ?? Math.max(0, total - 1);
    const text = buildCircleSummary(open.circle, open.ledger, current);
    setManualText(null);
    const outcome = await deliverShare(text, env.share ?? defaultShareEnv());
    if (outcome.kind === 'copied') setNotice(COPIED_TEXT);
    else if (outcome.kind === 'manual') {
      setNotice(MANUAL_SHARE_TEXT);
      setManualText(text);
    }
  };

  const restoreFile = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      setNotice(GENERIC_ERROR_TEXT);
      return;
    }
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setNotice(restoreErrorText(parsed.error.code));
      return;
    }
    const { circle, ledger } = parsed.value;
    const restored = await restoreBackup(parsed.value, env.newId(), {
      memberIds: circle.members.map(() => env.newId()),
      contributionIds: ledger.contributions.map(() => env.newId()),
      payoutIds: ledger.payouts.map(() => env.newId()),
    });
    if (!restored.ok) {
      setNotice(restoreErrorText(restored.error.code));
      return;
    }
    setNotice(`Restored as ${restored.value.circle.name}.`);
    setListVersion((v) => v + 1);
  };

  const openCircle = async (id: string) => {
    const [circle, ledger] = await Promise.all([loadCircle(id), loadLedger(id)]);
    if (!circle.ok || !ledger.ok) {
      setNotice(GENERIC_ERROR_TEXT);
      return;
    }
    setOpen({ circle: circle.value, ledger: ledger.value, stored: true });
    setNotice(null);
    setOpenName(circle.value.name);
    setScreen('circle');
  };

  const created = (circle: Circle, ledger: Ledger) => {
    setOpen({ circle, ledger, stored: false });
    setOpenName(circle.name);
    setNotice(null);
    setScreen('circle');
    void save();
  };

  const goToList = () => {
    setOpen(null);
    setManualText(null);
    setNotice(null);
    setSaveStatus(null);
    setScreen('list');
  };

  return (
    <main>
      <h1>
        <span className="app-icon" aria-hidden="true">🕯 </span>
        Candle Circle
      </h1>
      <StatusArea notice={notice} saveStatus={saveStatus} onRetry={() => void save()} />
      <section data-screen={screen}>
        {screen === 'list' && (
          <div className="screen-enter">
            <h2>Your circles</h2>
            <CircleList
              rows={rows}
              onStart={() => {
                setNotice(null);
                setScreen('create');
              }}
              onOpen={(id) => void openCircle(id)}
            />
            <p>
              <label>
                Restore a backup
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void restoreFile(file);
                  }}
                />
              </label>
            </p>
          </div>
        )}
        {screen === 'create' && (
          <div className="screen-enter">
            <nav className="screen-nav">
              <button type="button" className="secondary back-btn" onClick={goToList}>
                Back to circles
              </button>
            </nav>
            <h2>Start a circle</h2>
            <CreateCircleForm env={env} onCreated={created} onNotice={setNotice} />
          </div>
        )}
        {screen === 'circle' && (
          <div className="screen-enter">
            <nav className="screen-nav">
              <button type="button" className="secondary back-btn" onClick={goToList}>
                Back to circles
              </button>
            </nav>
            <h2>{openName}</h2>
            {open ? (
              <CircleScreen
                circle={open.circle}
                ledger={open.ledger}
                renderPayout={({ roundIndex }) => (
                  <PayoutPanel
                    circle={open.circle}
                    ledger={open.ledger}
                    roundIndex={roundIndex}
                    env={env}
                    onPaidOut={ledgerChanged}
                    onNotice={setNotice}
                  />
                )}
                renderRecordForm={({ memberId, roundIndex, onClose }) => (
                  <RecordPaymentForm
                    circle={open.circle}
                    ledger={open.ledger}
                    memberId={memberId}
                    roundIndex={roundIndex}
                    env={env}
                    onRecorded={ledgerChanged}
                    onNotice={setNotice}
                    onClose={onClose}
                  />
                )}
              />
            ) : null}
            <div className="screen-actions">
              <button type="button" className="secondary" onClick={saveBackup}>
                Save a backup
              </button>
              <button type="button" className="secondary" onClick={() => void shareStatus()}>
                Share circle status
              </button>
            </div>
            {manualText !== null && (
              <textarea readOnly aria-label="Circle status" value={manualText} rows={6} />
            )}
          </div>
        )}
      </section>
      <Footer />
    </main>
  );
}
