import type { CircleErrorCode } from '../domain/circle';

/**
 * An independent model of the ledger rules, used by the P4 model-based test.
 * It uses plain numbers and its own state shape. It does not import any rule
 * code from circle.ts (only the error code type), so a bug there cannot hide here.
 * Check orders follow design.md.
 */

export interface ModelCircle {
  contributionKobo: number;
  /** Member ids in payout order. */
  memberIds: readonly string[];
}

export interface ModelEntry {
  id: string;
  roundIndex: number;
}

export interface ModelState {
  /** Contribution entries: who paid how much in which round. */
  contributions: readonly (ModelEntry & { memberId: string; amountKobo: number })[];
  /** Payout entries. */
  payouts: readonly (ModelEntry & { recipientId: string; amountKobo: number })[];
}

export type ModelCommand =
  | { type: 'contribute'; id: string; roundIndex: number; memberId: string; amountKobo: number }
  | { type: 'payout'; id: string; roundIndex: number };

export type ModelOutcome =
  | { ok: true; state: ModelState }
  | { ok: false; code: CircleErrorCode };

export const EMPTY_MODEL_STATE: ModelState = { contributions: [], payouts: [] };

export function modelPot(circle: ModelCircle): number {
  return circle.contributionKobo * circle.memberIds.length;
}

/** Lowest round with no payout, or null when all rounds are paid out. */
export function modelCurrentRound(circle: ModelCircle, state: ModelState): number | null {
  for (let i = 0; i < circle.memberIds.length; i++) {
    if (!state.payouts.some((p) => p.roundIndex === i)) return i;
  }
  return null;
}

export function modelPaidBy(state: ModelState, roundIndex: number, memberId: string): number {
  return state.contributions
    .filter((c) => c.roundIndex === roundIndex && c.memberId === memberId)
    .reduce((sum, c) => sum + c.amountKobo, 0);
}

export function modelCollected(state: ModelState, roundIndex: number): number {
  return state.contributions
    .filter((c) => c.roundIndex === roundIndex)
    .reduce((sum, c) => sum + c.amountKobo, 0);
}

function idUsed(state: ModelState, id: string): boolean {
  return state.contributions.some((c) => c.id === id) || state.payouts.some((p) => p.id === id);
}

function roundInRange(circle: ModelCircle, roundIndex: number): boolean {
  return Number.isInteger(roundIndex) && roundIndex >= 0 && roundIndex <= circle.memberIds.length - 1;
}

function fail(code: CircleErrorCode): ModelOutcome {
  return { ok: false, code };
}

/** Predicts the outcome of one command. Never mutates its inputs. */
export function modelStep(circle: ModelCircle, state: ModelState, cmd: ModelCommand): ModelOutcome {
  const current = modelCurrentRound(circle, state);

  if (cmd.type === 'contribute') {
    if (!Number.isSafeInteger(cmd.amountKobo) || cmd.amountKobo < 1) return fail('INVALID_AMOUNT');
    if (!roundInRange(circle, cmd.roundIndex)) return fail('INVALID_ROUND');
    if (current === null) return fail('CYCLE_COMPLETE');
    if (cmd.roundIndex > current) return fail('FUTURE_ROUND');
    if (state.payouts.some((p) => p.roundIndex === cmd.roundIndex)) return fail('ROUND_CLOSED');
    if (!circle.memberIds.includes(cmd.memberId)) return fail('UNKNOWN_MEMBER');
    if (idUsed(state, cmd.id)) return fail('DUPLICATE_ID');
    if (
      modelPaidBy(state, cmd.roundIndex, cmd.memberId) + cmd.amountKobo >
      circle.contributionKobo
    ) {
      return fail('OVERPAYMENT');
    }
    return {
      ok: true,
      state: {
        contributions: [
          ...state.contributions,
          {
            id: cmd.id,
            roundIndex: cmd.roundIndex,
            memberId: cmd.memberId,
            amountKobo: cmd.amountKobo,
          },
        ],
        payouts: state.payouts,
      },
    };
  }

  if (!roundInRange(circle, cmd.roundIndex)) return fail('INVALID_ROUND');
  if (current === null) return fail('CYCLE_COMPLETE');
  if (state.payouts.some((p) => p.roundIndex === cmd.roundIndex)) return fail('ALREADY_PAID_OUT');
  if (cmd.roundIndex !== current) return fail('NOT_CURRENT_ROUND');
  if (modelCollected(state, cmd.roundIndex) !== modelPot(circle)) return fail('ROUND_NOT_FULL');
  if (idUsed(state, cmd.id)) return fail('DUPLICATE_ID');
  return {
    ok: true,
    state: {
      contributions: state.contributions,
      payouts: [
        ...state.payouts,
        {
          id: cmd.id,
          roundIndex: cmd.roundIndex,
          recipientId: circle.memberIds[cmd.roundIndex] as string,
          amountKobo: modelPot(circle),
        },
      ],
    },
  };
}
