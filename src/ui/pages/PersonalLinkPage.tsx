import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { parsePersonalLink } from '../../core/codes';
import { links } from '../../shell/links';
import { useServices } from '../../shell/services';
import { Avatar, Button, ButtonLink, Card, Icon } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName } from '../format';
import { Hint, Notice, StatTile } from '../molecules';
import { Hero, HeroStats, HeroText } from '../organisms';
import { identityDraw } from '../selectors/setup';
import { LoadingScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import styles from './PersonalLinkPage.module.css';

/** "Hi Devon, is this you?" Nothing opens or is saved until they say yes. */
export function PersonalLinkPage() {
  const { codes = '' } = useParams();
  const { port, device } = useServices();
  const navigate = useNavigate();
  const link = parsePersonalLink(codes);
  const { data: identity } = useQuery({
    queryKey: ['identify', codes],
    queryFn: () =>
      link
        ? port.identify(link.partnerCode, link.memberCode)
        : { error: { code: 'CODE_NOT_RECOGNISED', field: 'memberCode' } as const },
    // Each check of a wrong code uses up a try.
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  if (!identity) return <LoadingScreen />;
  if ('error' in identity || !link)
    return (
      <Screen
        title="This link didn’t work"
        footer={<ButtonLink href={links.open}>Enter my codes instead</ButtonLink>}
      >
        <TopBar title="This link didn’t work" backHref={links.home} />
        <Notice title="We couldn’t open this personal link">
          {'error' in identity
            ? errorText(identity.error)
            : 'Ask your banker to send the link again.'}
        </Notice>
      </Screen>
    );

  const { preview, name, halves, positions } = identity;
  const [position] = positions;
  const draw = position === undefined ? null : identityDraw(preview, position, halves);
  const first = firstName(name);
  return (
    <Screen
      title={`Hi ${first}, is this you?`}
      footer={
        <>
          <Hint>
            The app keeps the record in the United States and never holds money.{' '}
            <a href={links.privacy}>Privacy and terms</a>
          </Hint>
          <Button
            onClick={() => {
              device.savePartner({ ...link, role: 'member' });
              void navigate(`/p/${link.partnerCode}`);
            }}
          >
            Yes, that’s me
          </Button>
          <ButtonLink variant="secondary" href={links.openMember(link.partnerCode)}>
            This isn’t me
          </ButtonLink>
        </>
      }
    >
      <Hero>
        <span className={styles.avatar}>
          <Avatar name={name} tone="hero" />
        </span>
        <div>
          <h1 className={styles.title}>Hi {first}, is this you?</h1>
          <HeroText>{preview.bankerName} added you to</HeroText>
          <p className={styles.partner}>{preview.terms.name}</p>
        </div>
        {draw && (
          <HeroStats>
            <StatTile label="Your slot" value={`${String(position)} · ${draw.month}`} />
            <StatTile label="Your hand" value={draw.hand} />
            <StatTile label="Your draw" value={draw.amount} />
          </HeroStats>
        )}
      </Hero>
      <Card>
        <div className={styles.note}>
          <span className={styles.key}>
            <Icon name="key" />
          </span>
          <div>
            <h2 className={styles.noteTitle}>This link is just for you</h2>
            <p className={styles.noteText}>
              It opens the partner as {first}. Please don’t forward it. To invite someone, share the
              partner code instead.
            </p>
          </div>
        </div>
      </Card>
    </Screen>
  );
}
