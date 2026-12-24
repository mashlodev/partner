import { links } from '../../shell/links';
import { type BoardState, useBoards, useSavedPartners, useServices } from '../../shell/services';
import type { SavedPartner } from '../../shell/device';
import { formatPartnerCode } from '../../core/codes';
import { Avatar, IconLink, Tag } from '../atoms';
import { formatDate, formatMoney, jamaicaHour, plural } from '../format';
import { Amount, HeroAction, ListRow, StatTile } from '../molecules';
import { Hero, HeroActions, HeroStats, HeroText } from '../organisms';
import { greeting, mostUrgent, partnerRow, throwsDue } from '../selectors/home';
import { myDraw, thrownSoFar, viewerOf } from '../selectors/partner';
import { LoadingScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section } from '../templates/TopBar';
import styles from './HomePage.module.css';
import { WelcomePage } from './WelcomePage';

const ICONS = { member: 'users', banker: 'wallet', starting: 'calendar' } as const;

/** One saved partner, whatever state it is in. */
export function SavedPartnerRow({
  saved,
  result,
}: {
  readonly saved: SavedPartner;
  readonly result: BoardState | undefined;
}) {
  const { clock } = useServices();
  if (result?.state !== 'ready')
    return (
      <ListRow
        icon="users"
        title={formatPartnerCode(saved.partnerCode)}
        meta={result?.state === 'refused' ? 'Couldn’t open. Tap to see why' : 'Loading…'}
        href={links.partner(saved.partnerCode)}
      />
    );
  const row = partnerRow(result.board, clock.today());
  const isSettingUp = row.kind === 'starting' && row.role === 'Banker';
  const href = isSettingUp
    ? links.setup(3, row.partnerCode)
    : row.role === 'Banker'
      ? links.board(row.partnerCode)
      : links.partner(row.partnerCode);
  return (
    <ListRow
      icon={ICONS[row.kind]}
      tone={row.kind === 'banker' ? 'ink' : 'surface'}
      title={row.name}
      tag={<Tag tone={row.role === 'Banker' ? 'ink' : 'outline'}>{row.role}</Tag>}
      meta={row.meta}
      amount={row.amount}
      status={row.status}
      note={row.note}
      href={href}
    />
  );
}

export function HomePage() {
  const saved = useSavedPartners();
  const results = useBoards(saved);
  const { clock } = useServices();
  if (saved.length === 0) return <WelcomePage />;
  if (results.every((r) => r.state === 'loading')) return <LoadingScreen />;

  const today = clock.today();
  const boards = results.flatMap((r) => (r.state === 'ready' ? [r.board] : []));
  const urgent = mostUrgent(boards, today);
  const main = urgent?.board ?? boards[0];
  const code = main?.partnerCode ?? saved[0]?.partnerCode ?? '';
  const me = main && viewerOf(main);
  const draw = main && me && myDraw(main.partner, me.id);
  const thrown = main && me && thrownSoFar(main.partner, me.id);
  const due = throwsDue(boards, today);

  return (
    <Screen title="Home" nav={{ current: 'home', partnerCode: code }}>
      <Hero>
        <div className={styles.top}>
          <Avatar name={me?.name ?? 'You'} tone="hero" />
          <div className={styles.hello}>
            <h1 className={styles.greeting}>{greeting(jamaicaHour(clock.now()))}</h1>
            <HeroText>
              {plural(saved.length, 'partner')} ·{' '}
              {due > 0 ? `${plural(due, 'throw')} due` : 'no throws due'}
            </HeroText>
          </div>
          <IconLink icon="bell" label="Activity" href={links.activity(code)} tone="hero" />
        </div>
        {urgent ? (
          <div className={styles.next}>
            <HeroText>Next throw · {urgent.board.partner.terms.name}</HeroText>
            <Amount minor={urgent.next.amountMinor} size="display" tone="hero" />
            <HeroText>{urgent.next.dueText}</HeroText>
          </div>
        ) : (
          <div className={styles.next}>
            <p className={styles.clear}>You’re up to date</p>
            <HeroText>Nothing to throw right now</HeroText>
          </div>
        )}
        <HeroActions>
          {urgent && (
            <HeroAction icon="arrow-up-right" label="Throw" primary href={links.throwHand(code)} />
          )}
          {main?.partner.status !== 'draft' && (
            <HeroAction icon="users" label="Board" href={links.board(code)} />
          )}
          <HeroAction icon="more" label="More" href={links.partner(code)} />
        </HeroActions>
        {draw && thrown && (
          <HeroStats>
            <StatTile
              icon="arrow-down-left"
              label="Your draw"
              value={formatMoney(draw.amountMinor)}
              text={`Slot ${String(draw.position)} · ${formatDate(draw.drawDate, 'month-year')}`}
            />
            <StatTile
              icon="banknote"
              label="Thrown so far"
              value={formatMoney(thrown.minor)}
              text={`${String(thrown.months)} of ${plural(main.partner.terms.nHands, 'month')}`}
            />
          </HeroStats>
        )}
      </Hero>
      <Section
        title="Your partners"
        end={
          saved.length > 3 && (
            <a href={links.partners} className={styles.all}>
              See all
            </a>
          )
        }
      >
        <ul className={`plain-list ${styles.list ?? ''}`}>
          {saved.slice(0, 3).map((partner, i) => (
            <li key={partner.partnerCode}>
              <SavedPartnerRow saved={partner} result={results[i]} />
            </li>
          ))}
        </ul>
      </Section>
      <AddPartner />
    </Screen>
  );
}

/** The two ways to get another partner on this phone. */
export const AddPartner = () => (
  <div className="side-by-side">
    <div className={styles.add}>
      <ListRow icon="key" title="Open with a code" meta="Join one you’re in" href={links.open} />
    </div>
    <div className={styles.add}>
      <ListRow icon="plus" title="Start a partner" meta="Be the banker" href={links.newPartner} />
    </div>
  </div>
);
