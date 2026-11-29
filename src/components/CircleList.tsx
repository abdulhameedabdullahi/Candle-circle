export type CircleRow = {
  id: string;
  name: string;
  /** 1-based round shown to the user. */
  round: number;
  total: number;
  complete?: boolean;
};

export type CircleListProps = {
  rows: readonly CircleRow[];
  onStart: () => void;
  onOpen: (id: string) => void;
};

export const EMPTY_LIST_TEXT = 'No circles yet. Light your first candle.';

function nameHue(name: string): number {
  return name.split('').reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0) % 360, 7);
}

export function CircleList({ rows, onStart, onOpen }: CircleListProps) {
  return (
    <div>
      {rows.length === 0 ? (
        <p>{EMPTY_LIST_TEXT}</p>
      ) : (
        <ul className="member-list">
          {rows.map((row) => {
            const hue = nameHue(row.name);
            return (
              <li
                key={row.id}
                className="member-row circle-row"
                onClick={() => onOpen(row.id)}
              >
                <span
                  className="member-avatar"
                  aria-hidden="true"
                  style={{
                    background: `hsl(${hue}, 50%, 25%)`,
                    color: `hsl(${hue}, 70%, 80%)`,
                  }}
                >
                  {row.name[0]?.toUpperCase() ?? '?'}
                </span>
                <span className="circle-row__name">{row.name}</span>
                <span className="muted circle-row__meta">{`Round ${row.round} of ${row.total}`}</span>
                {row.complete && (
                  <span className="badge badge--complete">Complete</span>
                )}
                <button
                  type="button"
                  className="secondary"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(row.id);
                  }}
                >
                  Open
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" onClick={onStart}>
        Start a circle
      </button>
    </div>
  );
}
