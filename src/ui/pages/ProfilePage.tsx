import { useState } from 'react';
import { formatPartnerCode } from '../../core/codes';
import type { SavedPartner } from '../../shell/device';
import { useBoards, useSavedPartners, useServices } from '../../shell/services';
import { links } from '../../shell/links';
import { usePush } from '../../shell/usePush';
import { Button, ButtonLink, Card } from '../atoms';
import { Hint, ListRow } from '../molecules';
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
  const { forget } = usePush();
  const removingName = removing ? nameOf(saved.indexOf(removing), removing) : '';

  return (
    <Screen title="Profile" nav={first && { current: 'profile', partnerCode: first.partnerCode }}>
      <PageTitle
        title="Profile"
        text="There’s no account. This phone remembers your codes for each partner."
      />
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
            ))}
          </Card>
        ) : (
          <Hint icon="smartphone">Nothing is saved on this phone.</Hint>
        )}
      </Section>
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
