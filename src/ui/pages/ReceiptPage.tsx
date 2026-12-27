import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { links } from '../../shell/links';
import { useCopy } from '../../shell/share';
import { Avatar, Button, StatusChip, Tag } from '../atoms';
import { Hint, ReceiptRows } from '../molecules';
import { Barcode, Sheet, Ticket } from '../organisms';
import { drawReceipt, throwReceipt } from '../selectors/receipt';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import { BoardView } from './BoardPage';
import { PartnerDetail } from './PartnerPage';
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

/** A full screen on a phone. On anything wider, a ticket over the screen it belongs to. */
function ReceiptFrame({
  title,
  back,
  text,
  hint,
  children,
  ...context
}: PartnerContext & {
  readonly title: string;
  readonly back: string;
  readonly text: string;
  readonly hint?: ReactNode;
  readonly children: ReactNode;
}) {
  const isPhone = useBreakpoint() === 'phone';
  const navigate = useNavigate();
  if (isPhone)
    return (
      <Screen title={title} footer={<ReceiptActions text={text} />}>
        <TopBar title={title} backHref={back} closes />
        <div data-print>{children}</div>
        {hint}
      </Screen>
    );
  return (
    <>
      {context.board.viewer.role === 'banker' ? (
        <BoardView {...context} />
      ) : (
        <PartnerDetail {...context} />
      )}
      <Sheet title={title} shape="ticket" onClose={() => void navigate(back.replace('#', ''))}>
        <div data-print>{children}</div>
        <div className={styles.actions}>
          <ReceiptActions text={text} />
          {hint}
        </div>
      </Sheet>
    </>
  );
}

function ThrowReceiptView(context: PartnerContext) {
  const { board, code } = context;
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
    <ReceiptFrame
      {...context}
      title="Receipt"
      back={back}
      text={`${receipt.title}: ${receipt.amount} for ${receipt.partner}, ${receipt.period}. Receipt ${receipt.number}.`}
    >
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
    </ReceiptFrame>
  );
}

function DrawReceiptView(context: PartnerContext) {
  const { board, code } = context;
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
    <ReceiptFrame
      {...context}
      title="Draw receipt"
      back={back}
      text={`${receipt.title}: ${receipt.net}. ${receipt.text} Receipt ${receipt.number}.`}
      hint={
        <Hint icon="lock">
          Saved to the partner record · all {String(receipt.seenBy)} members can see it
        </Hint>
      }
    >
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
    </ReceiptFrame>
  );
}

export const ReceiptPage = () => (
  <PartnerScreen>{(context) => <ThrowReceiptView {...context} />}</PartnerScreen>
);
export const DrawReceiptPage = () => (
  <PartnerScreen>{(context) => <DrawReceiptView {...context} />}</PartnerScreen>
);
