import { useState } from 'react';
import type { KeyRequest } from '../../shell/dataPort';
import { Button, Card } from '../atoms';
import { errorText } from '../copy/errors';
import { formatTime, plural } from '../format';
import { Hint, ListRow, Notice } from '../molecules';
import { Sheet } from '../organisms';
import { bankerFirstName, bankerOf, viewerOf } from '../selectors/partner';
import type { PartnerContext } from '../templates/PartnerScreen';

/** Open requests for a new banker key: members can approve one, and the banker can stop it. */
export function KeyRequests({ board, sender }: Pick<PartnerContext, 'board' | 'sender'>) {
  const [showing, setShowing] = useState<KeyRequest | null>(null);
  const { answerKeyRequest, busy, error, clearError } = sender;
  const isBanker = board.viewer.role === 'banker';
  const me = viewerOf(board)?.id ?? '';
  const banker = bankerFirstName(board.partner);
  const fullName = bankerOf(board.partner)?.name ?? 'the banker';
  if (board.keyRequests.length === 0) return null;

  const close = () => {
    clearError();
    setShowing(null);
  };
  const answer = (request: KeyRequest) =>
    void answerKeyRequest(request.number).then((sent) => {
      if (sent) close();
    });

  return (
    <>
      <Card layout="rows">
        {board.keyRequests.map((request) => (
          <ListRow
            key={request.number}
            icon="key"
            tone="late"
            title="Someone needs a new banker key"
            meta={
              request.approvedBy.includes(me)
                ? `You approved · ${String(request.approvedBy.length)} of ${String(request.needed)}`
                : `Number ${request.number} · ${String(request.approvedBy.length)} of ${plural(request.needed, 'approval')}`
            }
            onClick={() => {
              clearError();
              setShowing(request);
            }}
            chevron
          />
        ))}
      </Card>
      {showing && (
        <Sheet
          title={isBanker ? 'Did you ask for a new key?' : `Is it really ${banker}?`}
          description={
            isBanker
              ? `Someone asked your members for a new banker key at ${formatTime(showing.askedAt)}, with the number ${showing.number}. If it wasn’t you, stop it now.`
              : `Someone says they are ${fullName} and lost their banker key. Whoever gets a new key runs the whole partner.`
          }
          onClose={close}
        >
          {!isBanker && (
            <Hint icon="phone">
              Call {banker} on a number you already have. Only approve if they tell you the number{' '}
              {showing.number}.
            </Hint>
          )}
          {error && (
            <Notice title={isBanker ? 'It wasn’t stopped' : 'You haven’t approved it'}>
              {errorText(error)}
            </Notice>
          )}
          {isBanker ? (
            <Button
              busy={busy}
              onClick={() => {
                answer(showing);
              }}
            >
              Stop this request
            </Button>
          ) : showing.approvedBy.includes(me) ? (
            <Hint icon="check">You’ve already approved this.</Hint>
          ) : (
            <Button
              busy={busy}
              onClick={() => {
                answer(showing);
              }}
            >
              I spoke to {banker}. Approve
            </Button>
          )}
          <Button variant="secondary" onClick={close}>
            Not now
          </Button>
        </Sheet>
      )}
    </>
  );
}
