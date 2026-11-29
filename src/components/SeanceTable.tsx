import type { Circle, RoundSummary } from '../domain/circle';
import { formatKobo } from '../domain/money';
import { seanceLayout } from '../domain-ui/seanceLayout';
import { Candle } from './Candle';

const SIZE = 400;

export interface SeanceTableProps {
  circle: Circle;
  summary: RoundSummary;
}

/** Picture only. All facts and actions live in the member list. */
export function SeanceTable({ circle, summary }: SeanceTableProps) {
  const n = circle.members.length;
  const points = seanceLayout(n, SIZE);
  const scale = Math.max(0.3, Math.min(1.2, (SIZE / Math.max(n, 1)) / 40));
  const statusById = new Map(summary.members.map((m) => [m.memberId, m.status] as const));
  const recipientIndex = circle.members.findIndex((m) => m.id === summary.recipient.id);
  const halo = recipientIndex >= 0 ? points[recipientIndex] : undefined;

  return (
    <svg
      className="seance-table"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      aria-hidden="true"
      focusable="false"
    >
      <circle className="table-disc" cx={SIZE / 2} cy={SIZE / 2} r={SIZE * 0.3} />
      {halo ? (
        <circle className="table-halo" cx={halo.x} cy={halo.y} r={32 * scale + 8} />
      ) : null}
      <text className="table-pot" x={SIZE / 2} y={SIZE / 2} fontSize={28} dominantBaseline="middle">
        {formatKobo(summary.collectedKobo)}
      </text>
      {circle.members.map((m, i) => {
        const p = points[i];
        if (!p) return null;
        return (
          <Candle
            key={m.id}
            x={p.x}
            y={p.y}
            scale={scale}
            status={statusById.get(m.id) ?? 'unpaid'}
          />
        );
      })}
    </svg>
  );
}
