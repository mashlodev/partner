import type { Sender } from '../../shell/services';
import { Button, Card, Icon } from '../atoms';
import { errorText } from '../copy/errors';
import { Notice } from '../molecules';
import type { SwapView } from '../selectors/setup';
import styles from './SwapCard.module.css';

interface SwapCardProps {
  readonly swap: SwapView;
  readonly sender: Sender;
  readonly memberId: string;
}

/** Organism. A swap someone asked for, with whatever this person can do about it. */
export function SwapCard({ swap, sender, memberId }: SwapCardProps) {
  const swapId = swap.id;
  const { send, busy, error } = sender;
  return (
    <Card>
      <div className={styles.swap}>
        <span className={styles.icon}>
          <Icon name="shuffle" />
        </span>
        <div className={styles.words}>
          <h2 className={styles.title}>{swap.title}</h2>
          <p className={styles.text}>{swap.text}</p>
          <p className={styles.text}>“{swap.reason}”</p>
        </div>
      </div>
      {error?.field === 'swapId' && (
        <Notice title="The swap didn’t change">{errorText(error)}</Notice>
      )}
      {swap.action !== 'wait' && (
        <div className="side-by-side">
          <Button
            variant="secondary"
            size="medium"
            busy={busy}
            onClick={() => void send({ type: 'decline-swap', swapId })}
          >
            Decline
          </Button>
          <Button
            size="medium"
            busy={busy}
            onClick={() =>
              void send(
                swap.action === 'agree'
                  ? { type: 'agree-swap', swapId, memberId }
                  : { type: 'approve-swap', swapId },
              )
            }
          >
            {swap.action === 'agree' ? 'Agree to swap' : 'Approve swap'}
          </Button>
        </div>
      )}
    </Card>
  );
}
