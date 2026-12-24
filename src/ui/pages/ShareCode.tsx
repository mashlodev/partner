import { formatMemberCode, formatPartnerCode } from '../../core/codes';
import { findMember } from '../../core/ledger';
import type { Board } from '../../shell/dataPort';
import { links, shareable, whatsApp } from '../../shell/links';
import { useCopy } from '../../shell/share';
import { Button, ButtonLink, Icon, IconButton } from '../atoms';
import { firstName, formatDate } from '../format';
import { Hint } from '../molecules';
import { Sheet } from '../organisms';
import { bankerFirstName, drawsOf } from '../selectors/partner';
import styles from './ShareCode.module.css';

interface ShareCodeProps {
  readonly board: Board;
  readonly memberId: string;
  readonly memberCode: string;
  readonly onClose: () => void;
}

/** A new code, shown this once, with every way to get it to the member (FR-14a). */
export function ShareCode({ board, memberId, memberCode, onClose }: ShareCodeProps) {
  const { said, copyText } = useCopy();
  const { partner, partnerCode } = board;
  const name = findMember(partner, memberId)?.name ?? '';
  const first = firstName(name);
  const [draw] = drawsOf(partner, memberId);
  const link = shareable(links.personal(partnerCode, memberCode));
  const where = draw
    ? ` (slot ${String(draw.position)}, ${formatDate(draw.drawDate, 'month-year')})`
    : '';
  const message = `Hi ${first}, you’re in ${partner.terms.name}${where}. Tap to open: ${link}, or enter partner code ${formatPartnerCode(partnerCode)} and your code ${formatMemberCode(memberCode)}. – ${bankerFirstName(partner)}`;
  return (
    <Sheet
      title={draw ? `${first} is in slot ${String(draw.position)}` : `${first}’s new code`}
      description={`Now send ${first} this member code. It’s only shown here.`}
      onClose={onClose}
    >
      <div data-print className={styles.slip}>
        <p className={styles.printed}>
          {name} · {partner.terms.name}
        </p>
        <dl className={styles.codes}>
          <div>
            <dt className={styles.label}>Partner code</dt>
            <dd className={styles.code}>{formatPartnerCode(partnerCode)}</dd>
          </div>
          <div>
            <dt className={styles.label}>{first}’s code</dt>
            <dd className={styles.code}>{formatMemberCode(memberCode)}</dd>
          </div>
        </dl>
        <div className={styles.link}>
          <Icon name="link" size={14} />
          <span className={styles.address}>{link}</span>
          <IconButton
            icon="copy"
            label="Copy the link"
            tone="sunken"
            size="compact"
            onClick={() => void copyText(link, 'Link')}
          />
        </div>
      </div>
      <section aria-label="Message preview" className={styles.message}>
        <h3 className={styles.previewTitle}>Message preview</h3>
        <p className={styles.previewText}>{message}</p>
      </section>
      <ButtonLink icon="message" target="_blank" rel="noopener noreferrer" href={whatsApp(message)}>
        Share on WhatsApp
      </ButtonLink>
      <div className="side-by-side">
        <Button
          variant="secondary"
          size="medium"
          icon="copy"
          onClick={() => void copyText(message, 'Message')}
        >
          Copy message
        </Button>
        <Button
          variant="secondary"
          size="medium"
          icon="printer"
          onClick={() => {
            window.print();
          }}
        >
          Print a slip
        </Button>
      </div>
      <p role="status" className={styles.said}>
        {said}
      </p>
      <Hint icon="lock">
        Only send this to {first}. Anyone with this code sees the board as {first}. You can reset it
        any time.
      </Hint>
      <Button variant="link" onClick={onClose} style={{ justifySelf: 'center' }}>
        Done
      </Button>
    </Sheet>
  );
}
