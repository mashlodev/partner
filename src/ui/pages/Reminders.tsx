import { useServices } from '../../shell/services';
import { usePush } from '../../shell/usePush';
import { Card, Toggle } from '../atoms';
import { Hint, Notice } from '../molecules';
import { Section } from '../templates/TopBar';
import styles from './ProfilePage.module.css';

const CANNOT = {
  install:
    'On an iPhone, first add this app to your Home Screen: tap Share, then “Add to Home Screen”. Open it from there, enter your code, and turn reminders on.',
  unsupported:
    'This browser can’t show reminders. Try Chrome on Android, or add the app on an iPhone.',
  blocked:
    'Notifications are blocked for this app. Allow them in your phone’s settings, then come back.',
} as const;

/** Turns this phone's reminders on or off, for every partner on it (FR-40). */
export function Reminders() {
  const { push } = useServices();
  const { state, isOn, busy, problem, change } = usePush();
  if (!push || !state) return null;
  return (
    <Section title="Reminders">
      <Card>
        {state === 'ready' ? (
          <div className={styles.setting}>
            <p id="reminders" className={styles.settingText}>
              Before your throw is due, on the day, and if it’s late. When you draw next. Bankers
              also hear about new throws and late members.
            </p>
            <Toggle
              label="Reminders on this phone"
              describedBy="reminders"
              checked={isOn}
              disabled={busy}
              onChange={(next) => void change(next)}
            />
          </div>
        ) : (
          <Hint icon="bell">{CANNOT[state]}</Hint>
        )}
      </Card>
      {problem && (
        <Notice title="Reminders didn’t change">
          {problem === 'refused'
            ? 'Your phone needs your permission to show them. Try again and choose Allow.'
            : 'We couldn’t connect. Check your internet, then try again.'}
        </Notice>
      )}
      <Hint>They show the partner’s name and the amount, even on a locked screen.</Hint>
    </Section>
  );
}
