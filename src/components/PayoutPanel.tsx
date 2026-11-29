import { recordPayout, roundSummary, type Circle, type Ledger } from '../domain/circle';
import { GENERIC_ERROR_TEXT } from '../domain-ui/messages';
import type { AppEnv } from '../App';
import { COMPLETE_TEXT } from './CircleScreen';

export function waitingText(n: number): string {
  return `Waiting for ${n} more ${n === 1 ? 'candle' : 'candles'}.`;
}

export interface PayoutPanelProps {
  circle: Circle;
  ledger: Ledger;
  roundIndex: number;
  env: Pick<AppEnv, 'newId' | 'now'>;
  /** Called with the new ledger after a payout is recorded. */
  onPaidOut: (ledger: Ledger) => void;
  /** Text for the status area (success or error). */
  onNotice: (text: string) => void;
}

export function PayoutPanel({ circle, ledger, roundIndex, env, onPaidOut, onNotice }: PayoutPanelProps) {
  const result = roundSummary(circle, ledger, roundIndex);
  if (!result.ok) return null;
  const summary = result.value;
  const recipient = summary.recipient.name;

  if (summary.remainingKobo !== 0) {
    const waiting = summary.members.filter((m) => m.status !== 'paid').length;
    return (
      <div className="payout-panel" data-ready="false">
        <p>{waitingText(waiting)}</p>
      </div>
    );
  }

  const handOver = () => {
    const paid = recordPayout(circle, ledger, {
      id: env.newId(),
      roundIndex,
      paidAt: env.now(),
    });
    if (!paid.ok) {
      onNotice(GENERIC_ERROR_TEXT);
      return;
    }
    const next = circle.members[roundIndex + 1];
    onNotice(next ? `Pot handed over to ${recipient}. Next up: ${next.name}.` : COMPLETE_TEXT);
    onPaidOut(paid.value);
  };

  return (
    <div className="payout-panel" data-ready="true">
      <p className="payout-panel__label">All candles lit — ready to hand over!</p>
      <button type="button" onClick={handOver}>
        Hand over the pot to {recipient}
      </button>
    </div>
  );
}
