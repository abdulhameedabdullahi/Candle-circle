import { useCallback, useEffect, useRef, useState } from 'react';
import './theme/theme.css';
import './theme/base.css';
import { currentRoundIndex, newLedger, type Circle, type Ledger } from './domain/circle';
import { GENERIC_ERROR_TEXT } from './domain-ui/messages';
import { persist, type SaveStatus } from './domain-ui/saving';
import { listCircles, loadCircle, loadLedger } from './storage';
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
};

export type Screen = 'list' | 'create' | 'circle';

export const defaultEnv: AppEnv = {
  newId: () => crypto.randomUUID(),
  now: () => new Date().toISOString(),
  randoms: (count) => {
    const values = crypto.getRandomValues(new Uint32Array(count));
    return Array.from(values, (v) => v / 2 ** 32);
  },
};

type OpenCircle = { circle: Circle; ledger: Ledger; stored: boolean };

export type AppProps = { env?: AppEnv };

export function App({ env = defaultEnv }: AppProps) {
  const [screen, setScreen] = useState<Screen>('list');
  const [notice, setNotice] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);
  const [rows, setRows] = useState<CircleRow[]>([]);
  const [openName, setOpenName] = useState('');
  const openRef = useRef<OpenCircle | null>(null);

  /** Saves the open circle. State is already updated, so a failed save keeps the change on screen. */
  const save = useCallback(async () => {
    const open = openRef.current;
    if (open === null) return;
    const status = await persist(open.circle, open.ledger, open.stored);
    if (status === 'saved') open.stored = true;
    setSaveStatus(status);
  }, []);

  // Load the list each time the list screen shows.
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
      const next: CircleRow[] = [];
      for (const circle of listed.value.circles) {
        const loaded = await loadLedger(circle.id);
        const ledger = loaded.ok ? loaded.value : newLedger(circle.id);
        const total = circle.members.length;
        const current = currentRoundIndex(circle, ledger);
        next.push({
          id: circle.id,
          name: circle.name,
          round: current === null ? total : current + 1,
          total,
        });
      }
      if (!cancelled) setRows(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [screen]);

  const openCircle = async (id: string) => {
    const [circle, ledger] = await Promise.all([loadCircle(id), loadLedger(id)]);
    if (!circle.ok || !ledger.ok) {
      setNotice(GENERIC_ERROR_TEXT);
      return;
    }
    openRef.current = { circle: circle.value, ledger: ledger.value, stored: true };
    setNotice(null);
    setOpenName(circle.value.name);
    setScreen('circle');
  };

  const created = (circle: Circle, ledger: Ledger) => {
    openRef.current = { circle, ledger, stored: false };
    setOpenName(circle.name);
    setNotice(null);
    setScreen('circle');
    void save();
  };

  const goToList = () => {
    openRef.current = null;
    setNotice(null);
    setSaveStatus(null);
    setScreen('list');
  };

  return (
    <main>
      <h1>Candle Circle</h1>
      <StatusArea notice={notice} saveStatus={saveStatus} onRetry={() => void save()} />
      <section data-screen={screen}>
        {screen === 'list' && (
          <>
            <h2>Your circles</h2>
            <CircleList
              rows={rows}
              onStart={() => {
                setNotice(null);
                setScreen('create');
              }}
              onOpen={(id) => void openCircle(id)}
            />
          </>
        )}
        {screen === 'create' && (
          <>
            <h2>Start a circle</h2>
            <CreateCircleForm env={env} onCreated={created} onNotice={setNotice} />
            <p>
              <button type="button" className="secondary" onClick={goToList}>
                Back to circles
              </button>
            </p>
          </>
        )}
        {screen === 'circle' && (
          <>
            <h2>{openName}</h2>
            <p className="muted">The circle table is coming soon.</p>
            <button type="button" className="secondary" onClick={goToList}>
              Back to circles
            </button>
          </>
        )}
      </section>
      <Footer />
    </main>
  );
}
