import { formatMemberCode, formatPartnerCode } from '../../core/codes';
import { links } from '../../shell/links';
import { useServices } from '../../shell/services';
import { Button, Card, Icon, Steps } from '../atoms';
import { Hint, ListRow } from '../molecules';
import { Hero } from '../organisms';
import { Screen } from '../templates/Screen';
import styles from './WelcomePage.module.css';

export function WelcomePage() {
  const { demo } = useServices();
  return (
    <Screen
      title="Welcome"
      footer={
        <>
          <Hint icon="smartphone">No account needed. Your partners are saved on this phone.</Hint>
          <Hint>
            This app keeps the record. It isn’t a bank and never holds your money.{' '}
            <a href={links.privacy}>Privacy and terms</a>
          </Hint>
        </>
      }
    >
      <Hero align="start">
        <span className={styles.badge}>
          <Icon name="users" size={20} />
        </span>
        <div>
          <h1 className={styles.title}>Partner</h1>
          <p className={styles.text}>
            Run a partner, or keep up with one you’re in. Everyone sees the same board.
          </p>
        </div>
        <Steps total={12} done={3} showCurrent tone="hero" />
      </Hero>
      <nav aria-label="Get started" className="stack">
        <div className={styles.first}>
          <ListRow
            icon="key"
            tone="ink"
            title="Open a partner I’m in"
            meta="Use the link or the codes your banker sent you."
            href={links.open}
            chevron
          />
        </div>
        <Card layout="rows">
          <ListRow
            icon="plus"
            tone="sunken"
            title="Start my own partner"
            meta="You’ll be the banker. Takes about 5 minutes."
            href={links.newPartner}
            chevron
          />
        </Card>
      </nav>
      {demo && (
        <section aria-labelledby="sample" className={styles.sample}>
          <h2 id="sample" className={styles.sampleTitle}>
            Sample data
          </h2>
          <p className={styles.sampleText}>
            This version runs on made-up people and money, and nothing leaves this phone. Look
            around as either side, or open one with partner code {formatPartnerCode('OFC7Q2K')} and
            member code {formatMemberCode('K7M42Q')}.
          </p>
          <div className="side-by-side">
            <Button
              variant="secondary"
              size="medium"
              onClick={() => {
                demo.openAs('member');
              }}
            >
              View as a member
            </Button>
            <Button
              variant="secondary"
              size="medium"
              onClick={() => {
                demo.openAs('banker');
              }}
            >
              View as the banker
            </Button>
          </div>
        </section>
      )}
    </Screen>
  );
}
