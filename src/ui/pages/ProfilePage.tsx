import { useState } from 'react';
import { formatPartnerCode } from '../../core/codes';
import type { SavedPartner } from '../../shell/device';
import { useBoards, useSavedPartners, useServices, useWaitingThrows } from '../../shell/services';
import { links } from '../../shell/links';
import { useForgetPush } from '../../shell/usePush';
import { Button, ButtonLink, Card } from '../atoms';
import { plural } from '../format';
import { Hint, ListRow, Notice } from '../molecules';
import { Sheet } from '../organisms';
import { viewerOf } from '../selectors/partner';
import { Screen } from '../templates/Screen';
import { PageTitle, Section } from '../templates/TopBar';
import { Reminders } from './Reminders';
import styles from './ProfilePage.module.css';

export function ProfilePage() {
  const saved = useSavedPartners();
  const results = useBoards(saved);
  const { device, demo } = useServices();
  const [removing, setRemoving] = useState<SavedPartner | null>(null);
  const [first] = saved;
  const nameOf = (i: number, partner: SavedPartner) => {
    const result = results[i];
    return result?.state === 'ready'
      ? result.board.partner.terms.name
      : formatPartnerCode(partner.partnerCode);
  };
  const whoIn = (i: number) => {
    const result = results[i];
    return result?.state === 'ready' ? (viewerOf(result.board)?.name ?? '') : '';
  };
  const meIn = (i: number) => {
    const result = results[i];
    return result?.state === 'ready' ? viewerOf(result.board)?.id : undefined;
  };
  const forget = useForgetPush();
  const unsent = useWaitingThrows(removing?.partnerCode ?? '').length;
  const removingName = removing ? nameOf(saved.indexOf(removing), removing) : '';

  return (
    <Screen
      title="Profile"
      top={
        <>
          {' '}
          <PageTitle
            title="Profile"
            text="There’s no account. This phone remembers your codes for each partner."
          />
        </>
      }
      aside={
        <>
          {' '}
          <Reminders />
          <Card layout="rows">
            <ListRow
              icon="lock"
              tone="sunken"
              title="Privacy and terms"
              meta="What we keep, who sees it, and how to delete it"
              href={links.privacy}
              chevron
            />
          </Card>
          {demo && (
            <Section title="Sample data">
              <Hint align="start">
                Puts the made-up partners back as they were and clears what you changed.
              </Hint>
              <Button
                variant="secondary"
                size="medium"
                onClick={() => {
                  demo.reset();
                }}
              >
                Start the sample again
              </Button>
            </Section>
          )}
        </>
      }
      nav={first && { current: 'profile', partnerCode: first.partnerCode }}
    >
      <Section title="On this phone">
        {first ? (
          <Card layout="rows">
            {saved.map((partner, i) => (
              <div key={partner.partnerCode} className={styles.row}>
                <div className={styles.words}>
                  <p className={styles.name}>{nameOf(i, partner)}</p>
                  <p className={styles.meta}>
                    {[whoIn(i), partner.role === 'banker' ? 'banker' : 'member']
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
                <div className={styles.actions}>
                  {partner.bankerKey !== undefined && partner.memberCode !== undefined && (
                    <Button
                      variant="link"
                      size="small"
                      onClick={() => {
                        device.savePartner({
                          ...partner,
                          role: partner.role === 'banker' ? 'member' : 'banker',
                        });
                      }}
                    >
                      Switch to {partner.role === 'banker' ? 'member' : 'banker'}
                    </Button>
                  )}
                  {meIn(i) !== undefined && (
                    <ButtonLink
                      variant="link"
                      size="small"
                      aria-label={`My details in ${nameOf(i, partner)}`}
                      href={links.details(partner.partnerCode, meIn(i) ?? '')}
                    >
                      My details
                    </ButtonLink>
                  )}
                  <Button
                    variant="link"
                    size="small"
                    aria-label={`Remove ${nameOf(i, partner)} from this phone`}
                    onClick={() => {
                      setRemoving(partner);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        ) : (
          <Hint icon="smartphone">Nothing is saved on this phone.</Hint>
        )}
      </Section>
      {removing && (
        <Sheet
          title={`Remove ${removingName}?`}
          description={
            removing.bankerKey === undefined
              ? 'This phone forgets your code. The partner carries on, and you can open it again with your member code.'
              : 'This phone forgets the banker key. Without a saved copy of it, you can’t open the banker view again.'
          }
          onClose={() => {
            setRemoving(null);
          }}
        >
          {unsent > 0 && (
            <Notice title={`${plural(unsent, 'throw')} not sent yet`}>
              Saved on this phone with no connection. Removing the partner deletes{' '}
              {unsent === 1 ? 'it' : 'them'}.
            </Notice>
          )}
          <Button
            onClick={() => {
              forget(removing);
              device.removePartner(removing.partnerCode);
              setRemoving(null);
            }}
          >
            Remove from this phone
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setRemoving(null);
            }}
          >
            Keep it
          </Button>
        </Sheet>
      )}
    </Screen>
  );
}
