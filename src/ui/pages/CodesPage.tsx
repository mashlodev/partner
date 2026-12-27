import { useState } from 'react';
import { formatBankerKey, formatPartnerCode } from '../../core/codes';
import { jamaicaDate } from '../../core/dates';
import { findMember } from '../../core/ledger';
import type { Member } from '../../core/types';
import type { CodeStatus } from '../../shell/dataPort';
import { links } from '../../shell/links';
import { useSavedPartners } from '../../shell/services';
import { useCopy } from '../../shell/share';
import { Avatar, Button, Card, IconButton, Tag } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, plural } from '../format';
import { Hint, Notice } from '../molecules';
import { Sheet } from '../organisms';
import { type PartnerContext, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import styles from './CodesPage.module.css';
import { KeySheet } from './KeySheet';
import { KeyRequests } from './KeyRequests';
import { ShareCode } from './ShareCode';

const statusText = (member: Member, status: CodeStatus, today: string) => {
  if (status.phones > 0) return `Opened on ${plural(status.phones, 'phone')}`;
  if (!member.hasApp) return 'You record their throws';
  const sent = jamaicaDate(status.issuedAt);
  return `Not opened yet · code made ${sent === today ? 'today' : formatDate(sent, 'day-month')}`;
};

function Codes({ board, code, today, sender }: PartnerContext) {
  const { partner, codes } = board;
  const key = useSavedPartners().find((p) => p.partnerCode === code)?.bankerKey ?? '';
  const [isShown, setIsShown] = useState(false);
  const [asking, setAsking] = useState<Member | null>(null);
  const [issued, setIssued] = useState<{ memberId: string; memberCode: string } | null>(null);
  const { said, copyText } = useCopy();
  const [spare, setSpare] = useState<string | null>(null);
  const { resetCode, makeSpareKey, busy, error } = sender;
  const rows = codes.flatMap((status) => {
    const member = findMember(partner, status.memberId);
    return member && member.status !== 'requested' ? [{ member, status }] : [];
  });
  const opened = rows.filter((row) => row.status.phones > 0).length;

  async function issue(member: Member) {
    const sent = await resetCode(member.id);
    if (!sent) return;
    setAsking(null);
    setIssued({ memberId: member.id, memberCode: sent.memberCode });
  }
  const back = partner.status === 'draft' ? links.setup(3, code) : links.board(code);

  return (
    <Screen
      title="Codes & access"
      top={
        <>
          {' '}
          <TopBar title="Codes & access" backHref={back} />
        </>
      }
      aside={
        <>
          {' '}
          <Section
            title="Member codes"
            end={
              <span className={styles.text}>
                {String(opened)} of {String(rows.length)} opened
              </span>
            }
          >
            {error && !asking && <Notice title="Nothing changed">{errorText(error)}</Notice>}
            <Card layout="rows">
              {rows.map(({ member, status }) => {
                const isOpened = status.phones > 0;
                const action = isOpened ? 'Reset' : member.hasApp ? 'Resend' : 'Print';
                return (
                  <div key={member.id} className={styles.member}>
                    <Avatar name={member.name} />
                    <div className={styles.words}>
                      <p className={styles.name}>
                        {member.name} {!member.hasApp && <Tag>No app</Tag>}
                      </p>
                      <p className={styles.text}>{statusText(member, status, today)}</p>
                    </div>
                    <Button
                      variant="link"
                      size="small"
                      aria-label={`${action} ${member.name}’s code`}
                      busy={busy}
                      onClick={() => {
                        // Nobody is using an unopened code, so replacing it signs nobody out.
                        if (isOpened) setAsking(member);
                        else void issue(member);
                      }}
                    >
                      {action}
                    </Button>
                  </div>
                );
              })}
            </Card>
            <Hint icon="alert">
              Resend, Print and Reset all make a new code, because codes aren’t kept where anyone
              can read them. The old one stops working.
            </Hint>
          </Section>
        </>
      }
    >
      <KeyRequests board={board} sender={sender} />
      <Card>
        <div className={styles.code}>
          <div className={styles.words}>
            <h2 className={styles.label}>Partner code</h2>
            <p className={styles.value}>{formatPartnerCode(code)}</p>
          </div>
          <IconButton
            icon="copy"
            label="Copy the partner code"
            tone="sunken"
            onClick={() => void copyText(formatPartnerCode(code), 'Partner code')}
          />
        </div>
        <p className={styles.text}>
          Shows the partner’s name and terms only. Safe to post in the group chat.
        </p>
      </Card>
      <Card>
        <div className={styles.code}>
          <div className={styles.words}>
            <h2 className={styles.label}>Banker key</h2>
            <p className={styles.value}>
              {isShown ? (
                formatBankerKey(key)
              ) : (
                <>
                  <span aria-hidden="true">•••• •••• ••••</span>
                  <span className="visually-hidden">Hidden</span>
                </>
              )}
            </p>
          </div>
          {isShown && (
            <IconButton
              icon="copy"
              label="Copy the banker key"
              tone="sunken"
              onClick={() => void copyText(formatBankerKey(key), 'Banker key')}
            />
          )}
          <IconButton
            icon="eye"
            label="Show the banker key"
            aria-pressed={isShown}
            tone="sunken"
            onClick={() => {
              setIsShown(!isShown);
            }}
          />
        </div>
        <p className={styles.text}>
          Opens the banker view on a new phone. Keep it private, like a bank PIN.
        </p>
      </Card>
      <Card>
        <div className={styles.code}>
          <div className={styles.words}>
            <h2 className={styles.label}>Spare key</h2>
            <p className={styles.text}>
              {board.hasSpareKey
                ? 'You’ve made one. Making another stops the first one working.'
                : 'Leave one with someone you trust, in case you lose this phone and your key.'}
            </p>
          </div>
          <Button
            variant="link"
            size="small"
            busy={busy}
            onClick={() =>
              void makeSpareKey().then((made) => {
                if (made) setSpare(made.spareKey);
              })
            }
          >
            {board.hasSpareKey ? 'Make another spare key' : 'Make a spare key'}
          </Button>
        </div>
      </Card>
      <p role="status" className={styles.said}>
        {said}
      </p>
      {asking && (
        <Sheet
          title={`Reset ${firstName(asking.name)}’s code?`}
          description={`This signs ${firstName(asking.name)} out on every phone until they enter the new code.`}
          onClose={() => {
            setAsking(null);
          }}
        >
          {error && <Notice title="The code didn’t change">{errorText(error)}</Notice>}
          <Button busy={busy} onClick={() => void issue(asking)}>
            Reset the code
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setAsking(null);
            }}
          >
            Keep the old one
          </Button>
        </Sheet>
      )}
      {spare !== null && (
        <KeySheet
          title="Your spare key"
          description="It’s only shown now. Print it or write it down, and leave it with someone you trust. It gets you a new banker key once, and signs out your old phone."
          label={`${partner.terms.name} · ${formatPartnerCode(code)} · spare key`}
          bankerKey={spare}
          onClose={() => {
            setSpare(null);
          }}
        >
          Whoever holds it can take over as banker, so choose carefully.
        </KeySheet>
      )}
      {issued && (
        <ShareCode
          board={board}
          {...issued}
          onClose={() => {
            setIssued(null);
          }}
        />
      )}
    </Screen>
  );
}

export const CodesPage = () => (
  <PartnerScreen bankerOnly>{(context) => <Codes {...context} />}</PartnerScreen>
);
