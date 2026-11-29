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

function nameHue(name: string): number {
  return name.split('').reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0) % 360, 7);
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
          const recordable = canRecord && status !== 'paid';
          const hue = nameHue(m.name);
          return (
            <li
              key={m.id}
              className={`member-row${recordable ? ' member-row--recordable' : ''}`}
              data-member-id={m.id}
              data-status={status}
              onClick={recordable ? () => onRecord(m.id) : undefined}
            >
              <span
                className="member-avatar"
                aria-hidden="true"
                style={{
                  background: `hsl(${hue}, 50%, 25%)`,
                  color: `hsl(${hue}, 70%, 80%)`,
                }}
              >
                {m.name[0]?.toUpperCase() ?? '?'}
              </span>
              <span className="member-name">{m.name}</span>
              <span className={`member-status badge badge--${status}`}>{STATUS_TEXT[status]}</span>
              {isRecipient ? (
                <span className="member-turn badge badge--recipient">Collects this round</span>
              ) : null}
              {recordable ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRecord(m.id);
                  }}
                >
                  Record payment for {m.name}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="muted">{MEMBER_NOTE}</p>
    </section>
  );
}
