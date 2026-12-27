import { type ReactNode, useState } from 'react';
import type { PlainDate } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import type { SavedPartner } from '../../shell/device';
import { links } from '../../shell/links';
import { type BoardState, useBoards, useSavedPartners, useServices } from '../../shell/services';
import { Avatar, ButtonLink, Card, Icon, IconLink, Tag, TextField } from '../atoms';
import { formatDate, formatMoney, jamaicaHour, plural } from '../format';
import {
  ActivityRow,
  Amount,
  HeroAction,
  Hint,
  ListRow,
  PartnerCard,
  StatTile,
} from '../molecules';
import { Hero, HeroActions, HeroStats, HeroText, PotBar, PotLines } from '../organisms';
import { recentActivity } from '../selectors/activity';
import {
  greeting,
  mainBoard,
  mostUrgent,
  partnerLink,
  readyBoards,
  searchPartners,
  throwsDue,
} from '../selectors/home';
import { boardStats, myDraw, progressOf, thrownSoFar, viewerOf } from '../selectors/partner';
import { LoadingScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, WideHeader } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import { useShortcut } from '../useShortcut';
import styles from './HomePage.module.css';
import { WelcomePage } from './WelcomePage';

/** One saved partner, whatever state it is in: a row on a phone, a card on anything wider. */
export function SavedPartnerRow({
  saved,
  result,
  look = 'row',
}: {
  readonly saved: SavedPartner;
  readonly result: BoardState | undefined;
  readonly look?: 'row' | 'card';
}) {
  const { clock } = useServices();
  const { name, href, icon, row, problem } = partnerLink(saved, result, clock.today());
  const isBanker = row?.role === 'Banker';
  const about = {
    href,
    icon,
    amount: row?.amount,
    status: row?.status,
    note: row?.note,
    tag: row && <Tag tone={isBanker ? 'ink' : 'outline'}>{row.role}</Tag>,
  };
  if (look === 'card')
    return (
      <PartnerCard {...about} name={name} isBanker={isBanker} meta={row?.meta ?? problem ?? ''} />
    );
  return (
    <ListRow
      {...about}
      title={name}
      tone={row?.kind === 'banker' ? 'ink' : 'surface'}
      meta={row?.meta ?? problem}
    />
  );
}

/** Every saved partner as a grid of cards. */
export const PartnerCards = ({
  saved,
  results,
  children,
}: {
  readonly saved: readonly SavedPartner[];
  readonly results: readonly BoardState[];
  readonly children?: ReactNode;
}) => (
  <ul className={`plain-list ${styles.cards ?? ''}`}>
    {saved.map((partner, i) => (
      <li key={partner.partnerCode}>
        <SavedPartnerRow saved={partner} result={results[i]} look="card" />
      </li>
    ))}
    {children && <li>{children}</li>}
  </ul>
);

/** This month in the partner Home is about, and who draws. */
export function MonthCard({ board, today }: { readonly board: Board; readonly today: PlainDate }) {
  const { partner } = board;
  const progress = progressOf(partner, today);
  const stats = boardStats(board, progress.period, today);
  return (
    <Card>
      <section aria-labelledby="month" className={styles.panel}>
        <div className={styles.panelTop}>
          <h2 id="month" className={styles.panelTitle}>
            {progress.month} in {partner.terms.name}
          </h2>
          <span className={styles.quiet}>{progress.text}</span>
        </div>
        <p className={styles.collected}>
          <strong>{stats.pot.confirmed}</strong> of {stats.pot.pot} collected
        </p>
        <PotBar pot={stats.pot} />
        <PotLines lines={stats.lines} />
        <p className={styles.drawer}>
          <Icon name="calendar" size={14} />
          Draw goes to {stats.drawer === 'You' ? 'you' : stats.drawer} · {stats.drawText}
        </p>
      </section>
    </Card>
  );
}

function RecentCard({
  boards,
  today,
  allHref,
}: {
  readonly boards: readonly Board[];
  readonly today: PlainDate;
  readonly allHref: string;
}) {
  const items = recentActivity(boards, today, 5);
  return (
    <Card>
      <section aria-labelledby="recent" className={styles.panel}>
        <div className={styles.panelTop}>
          <h2 id="recent" className={styles.panelTitle}>
            Recent activity
          </h2>
          <a href={allHref} aria-label="All activity" className={styles.all}>
            All
          </a>
        </div>
        <div>
          {items.map((item) => (
            <ActivityRow key={item.id} {...item} />
          ))}
        </div>
      </section>
    </Card>
  );
}

export function HomePage() {
  const saved = useSavedPartners();
  const results = useBoards(saved);
  const { clock } = useServices();
  const size = useBreakpoint();
  const [search, setSearch] = useState('');
  useShortcut('/', () => {
    document.querySelector<HTMLElement>('[data-search]')?.focus();
  });
  if (saved.length === 0) return <WelcomePage />;
  if (results.every((r) => r.state === 'loading')) return <LoadingScreen />;

  const today = clock.today();
  const boards = readyBoards(results);
  const urgent = mostUrgent(boards, today);
  const main = mainBoard(boards, today);
  const code = main?.partnerCode ?? saved[0]?.partnerCode ?? '';
  const me = main && viewerOf(main);
  const draw = main && me && myDraw(main.partner, me.id);
  const thrown = main && me && thrownSoFar(main.partner, me.id);
  const due = throwsDue(boards, today);
  const isPhone = size === 'phone';
  const hello = greeting(jamaicaHour(clock.now()));
  const summary = `${plural(saved.length, 'partner')} · ${due > 0 ? `${plural(due, 'throw')} due` : 'no throws due'}`;

  const hero = (
    <Hero align="split">
      {isPhone && (
        <div className={styles.top}>
          <Avatar name={me?.name ?? 'You'} tone="hero" />
          <div className={styles.hello}>
            <h1 className={styles.greeting}>{hello}</h1>
            <HeroText>{summary}</HeroText>
          </div>
          <IconLink icon="bell" label="Activity" href={links.activity(code)} tone="hero" />
        </div>
      )}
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
  );
  if (isPhone)
    return (
      <Screen title="Home" nav={{ current: 'home', partnerCode: code }}>
        {hero}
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

  const found = searchPartners(boards, search, today);
  const isSearching = search.trim() !== '';
  const isDesktop = size === 'desktop';
  return (
    <Screen title="Home" layout="wide" nav={{ current: 'home', partnerCode: code }}>
      <WideHeader
        title={hello}
        text={isDesktop ? `${summary} · ${formatDate(today, 'full')}` : summary}
      >
        {isDesktop && (
          <TextField
            label="Search partners or members"
            type="search"
            icon="search"
            compact
            data-search
            placeholder="Search partners or members"
            className={styles.search}
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value);
            }}
          />
        )}
        <IconLink icon="bell" label="Latest activity" href={links.activity(code)} />
      </WideHeader>
      <div className={styles.grid}>
        <div className={styles.hero}>{hero}</div>
        {main && main.partner.status !== 'draft' && (
          <div className={styles.month}>
            <MonthCard board={main} today={today} />
          </div>
        )}
        <div className={styles.partners}>
          {isSearching ? (
            <Section title="Found">
              <p role="status" className="visually-hidden">
                {plural(found.length, 'result')}
              </p>
              {found.length > 0 ? (
                <Card layout="rows">
                  {found.map(({ key, ...item }) => (
                    <ListRow key={key} tone="sunken" chevron {...item} />
                  ))}
                </Card>
              ) : (
                <Hint>No partner or member has that name.</Hint>
              )}
            </Section>
          ) : (
            <Section
              title="Your partners"
              end={
                <a href={links.partners} className={styles.all}>
                  See all
                </a>
              }
            >
              <PartnerCards saved={saved.slice(0, isDesktop ? 6 : 5)} results={results}>
                {!isDesktop && <AddCard />}
              </PartnerCards>
            </Section>
          )}
        </div>
        {boards.length > 0 && (
          <div className={styles.recent}>
            <RecentCard boards={boards} today={today} allHref={links.activity(code)} />
          </div>
        )}
      </div>
    </Screen>
  );
}

/** The same two ways, in a space the size of a card. */
export const AddCard = () => (
  <div className={styles.addCard}>
    <ButtonLink variant="secondary" size="medium" icon="key" href={links.open}>
      Open with a code
    </ButtonLink>
    <ButtonLink size="medium" icon="plus" href={links.newPartner}>
      Start a partner
    </ButtonLink>
  </div>
);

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
