import type { Circle, MemberRoundStatus, RoundSummary } from '../domain/circle';

export const STATUS_TEXT: Record<MemberRoundStatus, string> = {
  paid: 'Paid',
  part: 'Part paid',
  unpaid: 'Not paid yet',
};

export const MEMBER_NOTE = 'Candle Circle only records. Hand the money over yourselves.';

export interface MemberListProps {
  circle: Circle;
  summary: RoundSummary;
  /** False when the cycle is complete: no record buttons. */
  canRecord: boolean;
  onRecord: (memberId: string) => void;
  /** Ref for the list heading. It takes focus when a row's button is gone. */
  headingRef?: React.Ref<HTMLHeadingElement>;
}

export function MemberList({ circle, summary, canRecord, onRecord, headingRef }: MemberListProps) {
  const byId = new Map(summary.members.map((m) => [m.memberId, m] as const));
  return (
    <section aria-labelledby="member-list-heading">
      <h3 id="member-list-heading" tabIndex={-1} ref={headingRef}>
        Members
      </h3>
      <ul className="member-list">
        {circle.members.map((m) => {
          const row = byId.get(m.id);
          const status = row?.status ?? 'unpaid';
          const isRecipient = m.id === summary.recipient.id;
          return (
            <li key={m.id} className="member-row" data-member-id={m.id} data-status={status}>
              <span className="member-name">{m.name}</span>
              <span className={`member-status badge badge--${status}`}>{STATUS_TEXT[status]}</span>
              {isRecipient ? (
                <span className="member-turn badge badge--recipient">Collects this round</span>
              ) : null}
              {canRecord && status !== 'paid' ? (
                <>
                  {' '}
                  <button type="button" onClick={() => onRecord(m.id)}>
                    Record payment for {m.name}
                  </button>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="muted">{MEMBER_NOTE}</p>
    </section>
  );
}
