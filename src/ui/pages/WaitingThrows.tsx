import type { Board } from '../../shell/dataPort';
import { useServices, useWaitingThrows } from '../../shell/services';
import { Button, Card } from '../atoms';
import { errorText } from '../copy/errors';
import { formatMoney } from '../format';
import { ListRow, Notice } from '../molecules';
import { nameFor, periodMonth } from '../selectors/partner';

/** Throws saved on this phone with no connection, and any that were refused once sent (NFR-51). */
export function WaitingThrows({ board }: { readonly board: Board }) {
  const { device } = useServices();
  const waiting = useWaitingThrows(board.partnerCode);
  const remove = (id: string) => () => {
    device.changeWaiting((list) => list.filter((t) => t.id !== id));
  };
  return waiting.map(({ id, event, error }) => {
    const name = nameFor(board, event.memberId);
    const what = `${name === 'You' ? 'Your' : `${name}’s`} ${formatMoney(event.amountMinor)} throw for ${periodMonth(board.partner.terms, event.period)}`;
    return error ? (
      <Notice key={id} title={`${what} wasn’t recorded`}>
        {errorText(error)}{' '}
        <Button variant="link" size="small" onClick={remove(id)}>
          Got it
        </Button>
      </Notice>
    ) : (
      <Card key={id} layout="rows">
        <ListRow
          icon="upload"
          tone="sunken"
          title={what}
          meta="Saved on this phone. We’ll keep trying to send it."
        />
        <div>
          <Button variant="link" onClick={remove(id)}>
            Don’t send it
          </Button>
        </div>
      </Card>
    );
  });
}
