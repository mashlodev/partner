import { useParams } from 'react-router';
import { links } from '../../shell/links';
import { useCopy } from '../../shell/share';
import { Avatar, Button, StatusChip, Tag } from '../atoms';
import { Hint, ReceiptRows } from '../molecules';
import { Barcode, Ticket } from '../organisms';
import { drawReceipt, throwReceipt } from '../selectors/receipt';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import styles from './ReceiptPage.module.css';

const LOOK = {
  pending: { icon: 'arrow-up-right', tone: 'pending' },
  confirmed: { icon: 'check', tone: 'paid' },
  rejected: { icon: 'x', tone: 'late' },
  reversed: { icon: 'alert', tone: 'late' },
} as const;

/** Share as text, or save through the phone's own print screen, which can make a PDF. */
function ReceiptActions({ text }: { readonly text: string }) {
  const { said, shareText } = useCopy();
  return (
    <>
      <div className="side-by-side">
        <Button variant="secondary" icon="share" onClick={() => void shareText(text, 'Receipt')}>
          Share
        </Button>
        <Button
          icon="download"
          onClick={() => {
            window.print();
          }}
        >
          Save as PDF
        </Button>
      </div>
      <p role="status" className={styles.said}>
        {said}
      </p>
    </>
  );
}

function ThrowReceiptView({ board, code }: PartnerContext) {
  const { id = '' } = useParams();
  const receipt = throwReceipt(board, id);
  if (!receipt)
    return (
      <MessageScreen
        title="Receipt not found"
        text="We can’t find that throw."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  const back = board.viewer.role === 'banker' ? links.board(code) : links.home;
  return (
    <Screen
      title="Receipt"
      footer={
        <ReceiptActions
          text={`${receipt.title}: ${receipt.amount} for ${receipt.partner}, ${receipt.period}. Receipt ${receipt.number}.`}
        />
      }
    >
      <TopBar title="Receipt" backHref={back} closes />
      <div data-print>
        <Ticket
          {...LOOK[receipt.state]}
          title={receipt.title}
          text={receipt.text}
          parts={[
            {
              key: 'facts',
              content: (
                <>
                  <ReceiptRows
                    layout="pairs"
                    rows={[
                      ['Receipt no', receipt.number],
                      ['Amount', receipt.amount],
                      ['Partner', receipt.partner],
                      ['Period', receipt.period],
                      ['Date paid', receipt.paidOn],
                      ['Paid via', receipt.method],
                      ...(receipt.ref === undefined ? [] : [['Reference', receipt.ref] as const]),
                    ]}
                  />
                  <div className={styles.banker}>
                    <Avatar name={receipt.banker} />
                    <div className={styles.words}>
                      <p className={styles.name}>
                        {receipt.state === 'confirmed'
                          ? `Confirmed by ${receipt.banker}`
                          : receipt.banker}
                      </p>
                      <p className={styles.meta}>Banker · {receipt.decidedText}</p>
                    </div>
                    {receipt.state === 'confirmed' && <StatusChip status="paid" />}
                    {receipt.state === 'pending' && <StatusChip status="pending" />}
                  </div>
                </>
              ),
            },
            { key: 'code', content: <Barcode code={receipt.number} /> },
          ]}
        />
      </div>
    </Screen>
  );
}

function DrawReceiptView({ board, code }: PartnerContext) {
  const { id = '' } = useParams();
  const receipt = drawReceipt(board, id);
  if (!receipt)
    return (
      <MessageScreen
        title="Receipt not found"
        text="We can’t find that draw."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  const back = board.viewer.role === 'banker' ? links.board(code) : links.partner(code);
  const isDone = receipt.status === 'Received';
  return (
    <Screen
      title="Draw receipt"
      footer={
        <ReceiptActions
          text={`${receipt.title}: ${receipt.net}. ${receipt.text} Receipt ${receipt.number}.`}
        />
      }
    >
      <TopBar title="Draw receipt" backHref={back} closes />
      <div data-print>
        <Ticket
          icon="arrow-down-left"
          tone={
            isDone ? 'paid' : receipt.status === 'Waiting for them to confirm' ? 'pending' : 'late'
          }
          title={receipt.title}
          text={receipt.text}
          parts={[
            {
              key: 'details',
              content: (
                <>
                  <h3 className={styles.heading}>Payout details</h3>
                  <ReceiptRows
                    layout="list"
                    rows={[['Receipt no', receipt.number], ...receipt.details]}
                  />
                  <p className={styles.status}>
                    Status {isDone ? <Tag tone="paid">Received</Tag> : <Tag>{receipt.status}</Tag>}
                  </p>
                </>
              ),
            },
            {
              key: 'breakdown',
              content: (
                <>
                  <h3 className={styles.heading}>Draw breakdown</h3>
                  <ReceiptRows
                    layout="list"
                    rows={[...receipt.breakdown, ['Net draw', receipt.net]]}
                  />
                </>
              ),
            },
          ]}
        />
      </div>
      <Hint icon="lock">
        Saved to the partner record · all {String(receipt.seenBy)} members can see it
      </Hint>
    </Screen>
  );
}

export const ReceiptPage = () => (
  <PartnerScreen>{(context) => <ThrowReceiptView {...context} />}</PartnerScreen>
);
export const DrawReceiptPage = () => (
  <PartnerScreen>{(context) => <DrawReceiptView {...context} />}</PartnerScreen>
);
