import { useState } from 'react';
import { links } from '../../shell/links';
import { Button, Card, Segmented } from '../atoms';
import { ActivityRow, Hint } from '../molecules';
import { type ActivityKind, activityDays } from '../selectors/activity';
import { Columns } from '../templates/Columns';
import { type PartnerContext, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { PageTitle } from '../templates/TopBar';
import { hasInlinePanel, useBreakpoint } from '../useBreakpoint';
import styles from './ActivityPage.module.css';
import { MonthCard } from './HomePage';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'throws', label: 'Throws' },
  { value: 'draws', label: 'Draws' },
  { value: 'changes', label: 'Changes' },
] as const;
const PAGE = 6;

function Log({ board, code, today }: PartnerContext) {
  const [filter, setFilter] = useState<ActivityKind | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const hasSide = hasInlinePanel(useBreakpoint()) && board.partner.status !== 'draft';
  const days = activityDays(board, filter, today);
  return (
    <Screen
      title="Activity"
      layout={hasSide ? 'wide' : 'form'}
      nav={{ current: 'activity', partnerCode: code }}
    >
      <PageTitle
        title="Activity"
        text={`${board.partner.terms.name} · everything that changed, newest first`}
      />
      <Columns side={hasSide && <MonthCard board={board} today={today} />}>
        <div className={styles.filter}>
          <Segmented
            label="Show"
            hideLabel
            options={FILTERS}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setShown(PAGE);
            }}
          />
        </div>
        {days.length === 0 && <Hint>Nothing here yet.</Hint>}
        {days.slice(0, shown).map(({ day, items }) => (
          <section key={day} aria-label={day} className={styles.day}>
            <h2 className={styles.dayName}>{day}</h2>
            <Card layout="rows">
              {items.map((item) => (
                <ActivityRow key={item.id} {...item} />
              ))}
            </Card>
          </section>
        ))}
        {days.length > shown && (
          <Button
            variant="secondary"
            size="medium"
            onClick={() => {
              setShown(shown + PAGE * 2);
            }}
          >
            Show earlier days
          </Button>
        )}
        <Hint icon="lock">
          Nobody can edit or delete this record, including the banker.{' '}
          <a href={links.partner(code)} className={styles.link}>
            Back to the partner
          </a>
        </Hint>
      </Columns>
    </Screen>
  );
}

export const ActivityPage = () => (
  <PartnerScreen>{(context) => <Log {...context} />}</PartnerScreen>
);
