import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icon, IconButton, SlotTile, Tag } from '../atoms';
import { classes } from '../classes';
import type { SetupRow } from '../selectors/setup';
import { useBreakpoint } from '../useBreakpoint';
import styles from './SlotList.module.css';

interface SlotListProps {
  readonly rows: readonly SetupRow[];
  /** Returns whether the move was allowed. */
  readonly onMove: (from: number, to: number) => boolean;
  /** Anything else to do with a slot, at the end of its row. Only where rows are wide. */
  readonly endOf?: (row: SetupRow) => ReactNode;
}

/**
 * Organism. The draw order. Drag a row by its handle, or use the up and down buttons, which do
 * the same with a keyboard, a switch or a screen reader. A phone shows them once the handle is
 * pressed. Alt with an arrow key moves the row that has focus.
 */
export function SlotList({ rows, onMove, endOf }: SlotListProps) {
  const isPhone = useBreakpoint() === 'phone';
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ readonly from: number; readonly over: number } | null>(null);
  const [said, setSaid] = useState('');
  /** The button to focus once its row has moved. */
  const pressed = useRef<{ readonly at: number; readonly name: string } | null>(null);
  /** A drag ends with a click on the handle, which must not also toggle the buttons. */
  const dragged = useRef(false);

  useLayoutEffect(() => {
    if (!pressed.current) return;
    const { at, name } = pressed.current;
    pressed.current = null;
    list.current
      ?.querySelector<HTMLElement>(`[data-slot="${String(at)}"] [data-move="${name}"]`)
      ?.focus();
  });

  function move(from: number, to: number): boolean {
    const row = rows[from - 1];
    const target = rows[to - 1];
    if (from === to || !row || !target || !onMove(from, to)) return false;
    setActive(to);
    setSaid(`${row.names} now in slot ${String(to)}, ${target.drawDay}`);
    return true;
  }
  /** The next slot that way that can change places. */
  function nextTo(from: number, by: 1 | -1): number | undefined {
    let to = from + by;
    while (rows[to - 1]?.isFixed) to += by;
    return rows[to - 1] && to;
  }
  function step(from: number, by: 1 | -1, name = by < 0 ? 'up' : 'down') {
    const to = nextTo(from, by);
    if (to !== undefined && move(from, to)) pressed.current = { at: to, name };
  }
  const keys = (position: number) => (event: KeyboardEvent<HTMLElement>) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    step(position, event.key === 'ArrowUp' ? -1 : 1, event.currentTarget.dataset.move);
  };

  function rowAt(y: number): number {
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[data-slot]') ?? [])];
    const passed = items.filter((item) => {
      const box = item.getBoundingClientRect();
      return y > box.top;
    });
    return Math.max(1, passed.length);
  }
  const drags = (position: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragged.current = false;
      setDrag({ from: position, over: position });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!drag) return;
      const over = rowAt(event.clientY);
      if (over === drag.over) return;
      dragged.current = true;
      setDrag({ ...drag, over });
    },
    onPointerUp: () => {
      if (drag) move(drag.from, drag.over);
      setDrag(null);
    },
    onPointerCancel: () => {
      setDrag(null);
    },
  });

  return (
    <div className={styles.card}>
      <ol ref={list} className={styles.list}>
        {rows.map((row) => {
          const isActive = active === row.position || drag?.from === row.position;
          const isOver =
            drag !== null && !row.isFixed && drag.over === row.position && drag.over !== drag.from;
          return (
            <li
              key={row.position}
              data-slot={row.position}
              className={classes(
                styles.row,
                isActive && styles.active,
                isOver && (drag.over < drag.from ? styles.before : styles.after),
              )}
            >
              <SlotTile
                position={row.position}
                month={row.month}
                state={isActive ? 'active' : row.memberIds.length === 0 ? 'open' : 'taken'}
              />
              <span className={styles.middle}>
                <span className={styles.words}>
                  <span className={styles.name}>
                    {row.names}
                    {row.isLocked && (
                      <>
                        <Icon name="lock" size={12} />
                        <span className="visually-hidden"> trusted members only</span>
                      </>
                    )}
                    {row.isNoApp && <Tag>No app</Tag>}
                  </span>
                  <span className={styles.detail}>
                    {isPhone
                      ? row.detail
                      : row.memberIds.length > 0
                        ? row.meta
                        : 'Waiting for a member'}
                  </span>
                </span>
                {!isPhone && <span className={styles.date}>{row.drawFull}</span>}
                {(active === row.position || !isPhone) && !drag && !row.isFixed && (
                  <span className={styles.arrows}>
                    <IconButton
                      icon="chevron-up"
                      label={`Move ${row.names} up`}
                      size="compact"
                      tone="sunken"
                      data-move="up"
                      onKeyDown={keys(row.position)}
                      aria-disabled={nextTo(row.position, -1) === undefined}
                      onClick={() => {
                        step(row.position, -1);
                      }}
                    />
                    <IconButton
                      icon="chevron-down"
                      label={`Move ${row.names} down`}
                      size="compact"
                      tone="sunken"
                      data-move="down"
                      onKeyDown={keys(row.position)}
                      aria-disabled={nextTo(row.position, 1) === undefined}
                      onClick={() => {
                        step(row.position, 1);
                      }}
                    />
                  </span>
                )}
                {row.isFixed && !isPhone && <span className={styles.arrows} />}
                {endOf && <span className={styles.extra}>{endOf(row)}</span>}
              </span>
              {row.isFixed ? (
                <span className={styles.fixed}>
                  <Icon name="check" size={16} />
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Move ${row.names}, slot ${String(row.position)}`}
                  data-move="grip"
                  aria-expanded={isPhone ? active === row.position : undefined}
                  className={styles.grip}
                  {...drags(row.position)}
                  onKeyDown={keys(row.position)}
                  onClick={() => {
                    if (!dragged.current) setActive(active === row.position ? null : row.position);
                    dragged.current = false;
                  }}
                >
                  <Icon name="grip" size={16} />
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <p role="status" className="visually-hidden">
        {said}
      </p>
    </div>
  );
}
