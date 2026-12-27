import { useNavigate } from 'react-router';
import { links } from '../../shell/links';
import { Button } from '../atoms';
import { errorText } from '../copy/errors';
import { Hint, Notice } from '../molecules';
import { SlotList } from '../organisms';
import { setupRows } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import styles from './ArrangePage.module.css';
import { type DrawOrder, useDrawOrder } from './useDrawOrder';

/** Ways to set the whole order at once, and what came of the last one. */
export function OrderTools({ order }: { readonly order: DrawOrder }) {
  const { attempt, partner, said } = order;
  return (
    <>
      <div className={styles.sorts}>
        <Button
          variant="secondary"
          size="small"
          onClick={() => {
            attempt({ type: 'sort-slots', order: 'trust' }, 'Sorted by trust');
          }}
        >
          By trust
        </Button>
        <Button
          variant="secondary"
          size="small"
          onClick={() => {
            attempt({ type: 'sort-slots', order: 'joined' }, 'Sorted by join date');
          }}
        >
          By join date
        </Button>
        <Button
          variant="secondary"
          size="small"
          onClick={() => {
            attempt(
              {
                type: 'ballot',
                pinned: Array.from({ length: partner.terms.lockedSlots }, (_, i) => i + 1),
                seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
              },
              'The rest were drawn at random',
            );
          }}
        >
          Ballot the rest
        </Button>
      </div>
      <p role="status" className={styles.said}>
        {said}
      </p>
    </>
  );
}

/** Nothing is sent until "Save draw order". */
function Arrange({ board, code, sender }: PartnerContext) {
  const navigate = useNavigate();
  const order = useDrawOrder(board.partner, sender, false);
  const { busy, error } = sender;
  const back = links.setup(3, code);
  if (board.partner.status !== 'draft')
    return (
      <MessageScreen
        title="Already started"
        text="You can still change the draw order for anyone who hasn’t drawn, in Edit partner."
        href={links.edit(code)}
        action="Edit partner"
      />
    );
  const problem = order.refused ?? error;

  return (
    <Screen
      title="Draw order"
      footer={
        <>
          <Button
            busy={busy}
            onClick={() =>
              void order.save().then((isSaved) => {
                if (isSaved) void navigate(`/new/3/${code}`);
              })
            }
          >
            Save draw order
          </Button>
          <Hint>
            Members see the order when the partner starts. If you change it after that, everyone
            sees who moved and why.
          </Hint>
        </>
      }
    >
      <TopBar
        title="Draw order"
        backHref={back}
        end={
          order.hasChanges && (
            <Button variant="link" size="small" onClick={order.reset}>
              Reset
            </Button>
          )
        }
      />
      <Hint>
        Drag a member by the dots, or press the dots for arrows. Dates update as you move people.
      </Hint>
      <OrderTools order={order} />
      {problem && <Notice title="That order isn’t allowed">{errorText(problem)}</Notice>}
      <SlotList
        rows={setupRows(board, order.partner)}
        onMove={(from, to) => order.attempt({ type: 'move-slot', from, to })}
      />
    </Screen>
  );
}

export const ArrangePage = () => (
  <PartnerScreen bankerOnly>{(context) => <Arrange {...context} />}</PartnerScreen>
);
