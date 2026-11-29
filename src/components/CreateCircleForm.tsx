import { useState, type FormEvent } from 'react';
import {
  createCircle,
  newLedger,
  orderByDraw,
  type Circle,
  type Ledger,
  type Member,
} from '../domain/circle';
import { parseNairaToKobo } from '../domain/money';
import { createErrorText } from '../domain-ui/messages';
import type { AppEnv } from '../App';

export type CreateCircleFormProps = {
  env: AppEnv;
  onCreated: (circle: Circle, ledger: Ledger) => void;
  /** Called with the error text so the status area can carry it too. */
  onNotice: (text: string | null) => void;
};

function splitNames(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

export function CreateCircleForm({ env, onCreated, onNotice }: CreateCircleFormProps) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [membersText, setMembersText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const fail = (code: string) => {
    const text = createErrorText(code);
    setError(text);
    onNotice(text);
  };

  const draw = () => {
    const names = splitNames(membersText);
    if (names.length < 2) {
      fail('TOO_FEW_MEMBERS');
      return;
    }
    const members: Member[] = names.map((n) => ({ id: env.newId(), name: n }));
    const drawn = orderByDraw(members, env.randoms(members.length));
    if (!drawn.ok) {
      fail(drawn.error.code);
      return;
    }
    setMembersText(drawn.value.map((m) => m.name).join('\n'));
    setError(null);
    onNotice(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const kobo = parseNairaToKobo(amount);
    if (!kobo.ok) {
      fail('INVALID_AMOUNT');
      return;
    }
    const memberNames = splitNames(membersText);
    const result = createCircle({
      id: env.newId(),
      name,
      contributionKobo: kobo.value,
      memberNames,
      memberIds: memberNames.map(() => env.newId()),
    });
    if (!result.ok) {
      fail(result.error.code);
      return;
    }
    setError(null);
    onNotice(null);
    onCreated(result.value, newLedger(result.value.id));
  };

  return (
    <form onSubmit={submit} noValidate aria-describedby={error === null ? undefined : 'create-error'}>
      <label htmlFor="circle-name">Circle name</label>
      <input
        id="circle-name"
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <label htmlFor="circle-amount">Amount each person pays per round (₦)</label>
      <input
        id="circle-amount"
        type="text"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <label htmlFor="circle-members">Members (one name per line)</label>
      <textarea
        id="circle-members"
        rows={6}
        placeholder={'Ada\nBola\nChi\nDami'}
        value={membersText}
        onChange={(e) => setMembersText(e.target.value)}
      />
      {error !== null && (
        <p id="create-error" className="error">
          {error}
        </p>
      )}
      <p>
        <button type="button" className="secondary" onClick={draw}>
          Draw the order
        </button>{' '}
        <button type="submit">Light the circle</button>
      </p>
    </form>
  );
}
