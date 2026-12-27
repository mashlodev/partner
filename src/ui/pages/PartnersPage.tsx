import { useBoards, useSavedPartners } from '../../shell/services';
import { Card } from '../atoms';
import { Hint } from '../molecules';
import { Screen } from '../templates/Screen';
import { PageTitle } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import { AddCard, AddPartner, PartnerCards, SavedPartnerRow } from './HomePage';

export function PartnersPage() {
  const saved = useSavedPartners();
  const results = useBoards(saved);
  const [first] = saved;
  const isPhone = useBreakpoint() === 'phone';
  return (
    <Screen
      title="Your partners"
      layout={isPhone ? 'form' : 'wide'}
      nav={first && { current: 'partners', partnerCode: first.partnerCode }}
    >
      <PageTitle title="Your partners" text="Every partner opened on this device." />
      {first && !isPhone ? (
        <PartnerCards saved={saved} results={results}>
          <AddCard />
        </PartnerCards>
      ) : first ? (
        <Card>
          <ul className="plain-list">
            {saved.map((partner, i) => (
              <li key={partner.partnerCode}>
                <SavedPartnerRow saved={partner} result={results[i]} />
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Hint icon="users">None yet. Open one you’re in, or start your own.</Hint>
      )}
      {(isPhone || !first) && <AddPartner />}
    </Screen>
  );
}
