import { useState } from 'react';
import { EditDetailsSheet } from './EditDetailsSheet';
import { useParams } from 'react-router';
import { findMember } from '../../core/ledger';
import { links } from '../../shell/links';
import { Button, Card } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName } from '../format';
import { Hint, KVRow, Notice } from '../molecules';
import { Sheet } from '../organisms';
import { canEditMember } from '../selectors/edit';
import { deletionOf, viewerOf } from '../selectors/partner';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';

type Asking = 'delete-phone' | 'delete-name';

/** What is held about one person, and how to have it deleted (FR-62). */
function Details({ board, code, sender }: PartnerContext) {
  const { id = '' } = useParams();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const { partner } = board;
  const { send, busy, error, clearError } = sender;
  const member = findMember(partner, id);
  const isMe = viewerOf(board)?.id === id;
  // Members only see their own.
  if (!member || (board.viewer.role !== 'banker' && !isMe))
    return (
      <MessageScreen
        title="Details not found"
        text="You can only open your own details."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );

  const first = firstName(member.name);
  const whose = isMe ? 'your' : `${first}’s`;
  const title = isMe ? 'My details' : `${first}’s details`;
  const { isNameDeleted, canDeleteName } = deletionOf(partner, member);
  const ask = (what: Asking) => () => {
    clearError();
    setAsking(what);
  };
  const close = () => {
    clearError();
    setAsking(null);
  };

  return (
    <Screen
      title={title}
      top={
        <>
          {' '}
          <TopBar
            title={title}
            backHref={
              isMe
                ? links.profile
                : partner.status === 'draft'
                  ? links.setup(3, code)
                  : links.member(code, id)
            }
          />
        </>
      }
      aside={
        <>
          {' '}
          {canEditMember(board, member) && (
            <Button
              onClick={() => {
                clearError();
                setIsEditing(true);
              }}
            >
              Edit {whose} details
            </Button>
          )}
          {member.phone !== undefined && (
            <Button variant="secondary" onClick={ask('delete-phone')}>
              Delete {whose} phone number
            </Button>
          )}
          {!isNameDeleted &&
            (canDeleteName ? (
              <Button variant="secondary" onClick={ask('delete-name')}>
                Delete {whose} name{member.phone !== undefined && ' and phone number'}
              </Button>
            ) : (
              <Hint icon="lock">
                {isMe ? 'Your' : 'Their'} name can be deleted once this partner ends. Until then,
                the others need to see who has thrown.
              </Hint>
            ))}
          <Hint>
            <a href={links.privacy}>What we keep and who sees it</a>
          </Hint>
        </>
      }
    >
      <Section title={partner.terms.name}>
        <Card layout="rows">
          <dl style={{ margin: 0 }}>
            <KVRow
              label="Name"
              value={isNameDeleted ? `Deleted. Shows as ${member.name}` : member.name}
            />
            <KVRow label="Phone number" value={member.phone ?? 'None saved'} />
          </dl>
        </Card>
      </Section>
      {isEditing && (
        <EditDetailsSheet
          member={member}
          whose={whose}
          sender={sender}
          onClose={() => {
            clearError();
            setIsEditing(false);
          }}
        />
      )}
      {asking && (
        <Sheet
          title={
            asking === 'delete-phone' ? `Delete ${whose} phone number?` : `Delete ${whose} name?`
          }
          description={
            asking === 'delete-phone'
              ? 'It’s removed for good. This can’t be undone.'
              : `${isMe ? 'You' : 'They'} will show as “Former member” with a number, and any phone number goes too. The payments stay. This can’t be undone.`
          }
          onClose={close}
        >
          {error && <Notice title="Nothing was deleted">{errorText(error)}</Notice>}
          <Button
            busy={busy}
            onClick={() =>
              void send({ type: asking, memberId: id }).then((sent) => {
                if (sent) close();
              })
            }
          >
            Delete for good
          </Button>
          <Button variant="secondary" onClick={close}>
            Keep {asking === 'delete-phone' ? 'the number' : 'the name'}
          </Button>
        </Sheet>
      )}
    </Screen>
  );
}

export const DetailsPage = () => (
  <PartnerScreen>{(context) => <Details {...context} />}</PartnerScreen>
);
