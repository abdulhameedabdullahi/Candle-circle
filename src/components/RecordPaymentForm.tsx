import { useId, useState } from 'react';
import { recordContribution, roundSummary, type Circle, type Ledger } from '../domain/circle';
import { formatKobo, parseNairaToKobo } from '../domain/money';
import { contributionErrorText, createErrorText } from '../domain-ui/messages';
import type { AppEnv } from '../App';

/** Plain naira text with no symbol, built with integer maths: 500000 -> "5000", 150050 -> "1500.50". */
export function koboToNairaText(kobo: number): string {
  const naira = Math.floor(kobo / 100);
  const rest = kobo % 100;
  return rest === 0 ? String(naira) : `${naira}.${String(rest).padStart(2, '0')}`;
}

export interface RecordPaymentFormProps {
  circle: Circle;
  ledger: Ledger;
  memberId: string;
  roundIndex: number;
  env: Pick<AppEnv, 'newId' | 'now'>;
  /** Called with the new ledger after a payment is recorded. */
  onRecorded: (ledger: Ledger) => void;
  /** Text for the status area (success or error). */
  onNotice: (text: string) => void;
  onClose: () => void;
}

export function RecordPaymentForm({
  circle,
  ledger,
  memberId,
  roundIndex,
  env,
  onRecorded,
  onNotice,
  onClose,
}: RecordPaymentFormProps) {
  const member = circle.members.find((m) => m.id === memberId);
  const before = roundSummary(circle, ledger, roundIndex);
  const owedBefore = before.ok ? before.value.members.find((m) => m.memberId === memberId)?.owedKobo : undefined;

  const [text, setText] = useState(owedBefore === undefined ? '' : koboToNairaText(owedBefore));
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();

  if (!member) return null;
  const name = member.name;

  const fail = (message: string) => {
    setError(message);
    onNotice(message);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const owedText = owedBefore === undefined ? '' : formatKobo(owedBefore);
    const parsed = parseNairaToKobo(text);
    if (!parsed.ok) {
      fail(contributionErrorText('INVALID_AMOUNT', name, owedText));
      return;
    }
    const result = recordContribution(circle, ledger, {
      id: env.newId(),
      roundIndex,
      memberId,
      amountKobo: parsed.value,
      paidAt: env.now(),
    });
    if (!result.ok) {
      fail(contributionErrorText(result.error.code, name, owedText));
      return;
    }
    const after = roundSummary(circle, result.value, roundIndex);
    const owedAfter = after.ok ? after.value.members.find((m) => m.memberId === memberId)?.owedKobo : undefined;
    if (owedAfter === undefined) {
      onRecorded(result.value);
      fail(createErrorText('OTHER'));
      return;
    }
    onNotice(
      owedAfter === 0
        ? `${name}'s candle is lit.`
        : `${name} has paid part. ${formatKobo(owedAfter)} to go.`,
    );
    onRecorded(result.value);
    onClose();
  };

  return (
    <form className="record-form" onSubmit={submit} noValidate>
      <p>
        <label htmlFor={inputId}>Amount paid (₦)</label>
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? errorId : undefined}
        />
      </p>
      {error !== null && <p id={errorId}>{error}</p>}
      <p>
        <button type="submit">Light the candle</button>{' '}
        <button type="button" className="secondary" onClick={onClose}>
          Not now
        </button>
      </p>
    </form>
  );
}
