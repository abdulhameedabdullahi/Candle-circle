import { useEffect, useRef, useState } from 'react';
import { currentRoundIndex, roundSummary, type Circle, type Ledger } from '../domain/circle';
import { formatKobo } from '../domain/money';
import { GENERIC_ERROR_TEXT } from '../domain-ui/messages';
import { MemberList } from './MemberList';
import { SeanceTable } from './SeanceTable';

export const COMPLETE_TEXT = 'The circle is complete. Every candle has had its turn.';

export interface CircleScreenProps {
  circle: Circle;
  ledger: Ledger;
  /**
   * Task 14 hook: renders the payment form for the open member.
   * Receives the member id and a close callback. Without it a placeholder shows.
   */
  renderRecordForm?: (args: {
    memberId: string;
    roundIndex: number;
    onClose: () => void;
  }) => React.ReactNode;
  /** Task 15 hook: renders the payout panel for the current round. */
  renderPayout?: (args: { roundIndex: number }) => React.ReactNode;
}

export function CircleScreen({ circle, ledger, renderRecordForm, renderPayout }: CircleScreenProps) {
  /** Which member's payment form is open, or null. */
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);
  /** Which member's button opened the form, so focus can go back to it. */
  const [openerId, setOpenerId] = useState<string | null>(null);
  const [pendingFocus, setPendingFocus] = useState<'form' | 'opener' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (pendingFocus === null) return;
    if (pendingFocus === 'form') {
      rootRef.current?.querySelector<HTMLElement>('.record-form input')?.focus();
    } else {
      const rows = rootRef.current?.querySelectorAll<HTMLElement>('li[data-member-id]');
      const row = Array.from(rows ?? []).find((el) => el.dataset.memberId === openerId);
      const opener = row?.querySelector<HTMLElement>('button');
      (opener ?? headingRef.current)?.focus();
    }
    setPendingFocus(null);
  }, [pendingFocus, openerId]);

  const openForm = (memberId: string) => {
    setOpenMemberId(memberId);
    setOpenerId(memberId);
    setPendingFocus('form');
  };
  const closeForm = () => {
    setOpenMemberId(null);
    setPendingFocus('opener');
  };

  const total = circle.members.length;
  const current = currentRoundIndex(circle, ledger);
  const complete = current === null;
  const shownRound = complete ? total - 1 : current;
  const result = roundSummary(circle, ledger, shownRound);

  if (!result.ok) {
    return <p role="alert">{GENERIC_ERROR_TEXT}</p>;
  }
  const summary = result.value;
  const openMember =
    !complete && openMemberId !== null ? circle.members.find((m) => m.id === openMemberId) : undefined;

  const percent = complete
    ? 100
    : summary.expectedKobo === 0
      ? 0
      : Math.min(100, Math.round((summary.collectedKobo / summary.expectedKobo) * 100));

  return (
    <div className="circle-screen" ref={rootRef}>
      {complete ? (
        <h3>{COMPLETE_TEXT}</h3>
      ) : (
        <h3>
          Round {shownRound + 1} of {total}: {summary.recipient.name} collects
        </h3>
      )}
      <p>
        {formatKobo(summary.collectedKobo)} of {formatKobo(summary.expectedKobo)} in the pot
      </p>
      <div
        className="round-progress"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Pot collected"
      >
        <div className="round-progress__fill" style={{ width: `${percent}%` }} />
      </div>
      <SeanceTable circle={circle} summary={summary} />
      <MemberList
        circle={circle}
        summary={summary}
        canRecord={!complete}
        onRecord={openForm}
        headingRef={headingRef}
      />
      {!complete && renderPayout ? renderPayout({ roundIndex: shownRound }) : null}
      {openMember ? (
        renderRecordForm ? (
          renderRecordForm({
            memberId: openMember.id,
            roundIndex: shownRound,
            onClose: closeForm,
          })
        ) : (
          <div className="record-placeholder">
            <p>The payment form for {openMember.name} is coming soon.</p>
            <button type="button" className="secondary" onClick={closeForm}>
              Close
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}
