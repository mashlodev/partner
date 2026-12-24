import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CoreError, EventBody } from '../../core/types';
import { links } from '../../shell/links';
import { useServices } from '../../shell/services';
import { Button } from '../atoms';
import { errorText } from '../copy/errors';
import { Hint, Notice } from '../molecules';
import { SlotList } from '../organisms';
import { setupRows, withChanges } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import styles from './ArrangePage.module.css';

/** Changes are tried out here first. Nothing is sent until "Save draw order". */
function Arrange({ board, code, sender }: PartnerContext) {
  const navigate = useNavigate();
  const { clock } = useServices();
  const [changes, setChanges] = useState<readonly EventBody[]>([]);
  const [refused, setRefused] = useState<CoreError | null>(null);
  const [said, setSaid] = useState('');
  const { send, busy, error } = sender;
  const back = links.setup(3, code);
  if (board.partner.status !== 'draft')
    return (
      <MessageScreen
        title="Already started"
        text="After the start, two members can swap draws if both agree."
        href={links.board(code)}
        action="Go to the board"
      />
    );
  const preview = withChanges(board.partner, changes, clock.now());
  const partner = 'error' in preview ? board.partner : preview.partner;
  const { lockedSlots } = partner.terms;

  function attempt(change: EventBody, message = ''): boolean {
    const next = [...changes, change];
    const result = withChanges(board.partner, next, clock.now());
    setSaid(message);
    if ('error' in result) {
      setRefused(result.error);
      return false;
    }
    setRefused(null);
    setChanges(next);
    return true;
  }
  async function save() {
    for (const change of changes) {
      if (!(await send(change))) return;
      setChanges((left) => left.slice(1));
    }
    void navigate(`/new/3/${code}`);
  }

  return (
    <Screen
      title="Draw order"
      footer={
        <>
          <Button busy={busy} onClick={() => void save()}>
            Save draw order
          </Button>
          <Hint>
            Members see the order when the partner starts. After that, swaps need both members to
            agree.
          </Hint>
        </>
      }
    >
      <TopBar
        title="Draw order"
        backHref={back}
        end={
          changes.length > 0 && (
            <Button
              variant="link"
              size="small"
              onClick={() => {
                setChanges([]);
                setRefused(null);
                setSaid('Put back as it was');
              }}
            >
              Reset
            </Button>
          )
        }
      />
      <Hint>
        Drag a member by the dots, or press the dots for arrows. Dates update as you move people.
      </Hint>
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
                pinned: Array.from({ length: lockedSlots }, (_, i) => i + 1),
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
      {(refused ?? error) && (
        <Notice title="That order isn’t allowed">
          {errorText((refused ?? error) as CoreError)}
        </Notice>
      )}
      <SlotList
        rows={setupRows(board, partner)}
        onMove={(from, to) => attempt({ type: 'move-slot', from, to })}
      />
    </Screen>
  );
}

export const ArrangePage = () => (
  <PartnerScreen bankerOnly>{(context) => <Arrange {...context} />}</PartnerScreen>
);
