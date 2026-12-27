import { type ReactNode } from 'react';
import { links } from '../../shell/links';
import { Card } from '../atoms';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import styles from './PrivacyPage.module.css';

/** Set when the app is built. Left out, people are sent to their banker. */
const contact = import.meta.env.VITE_PRIVACY_CONTACT;

const Topic = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <Section title={title}>
    <Card>
      <div className={styles.text}>{children}</div>
    </Card>
  </Section>
);

/** What the app keeps, who sees it and how to have it deleted (NFR-23), and what it isn't (NFR-25). */
export function PrivacyPage() {
  return (
    <Screen
      title="Privacy and terms"
      top={
        <>
          {' '}
          <TopBar title="Privacy and terms" backHref={links.home} />
        </>
      }
      aside={
        <>
          {' '}
          <Topic title="Where it’s stored">
            <p>
              In a database run by Supabase in the United States, so your details leave Jamaica. The
              website itself is served by GitHub. If you turn on reminders, they pass through Apple,
              Google, Microsoft or Mozilla, depending on your phone.
            </p>
            <p>
              Your phone also remembers your codes and the last board it opened. “Remove” in your
              Profile clears them from that phone.
            </p>
          </Topic>
          <Topic title="How long we keep it">
            <p>
              Until you ask for it to be deleted. Your name and payments aren’t deleted
              automatically, even after a partner ends.
            </p>
            <p>
              If you ask to join and the banker doesn’t approve you, your request is deleted when
              the partner starts.
            </p>
          </Topic>
          <Topic title="Deleting your details">
            <p>
              In Profile, choose “My details”. You can delete your phone number at any time, and
              your name once the partner has ended. If you don’t use the app, your banker can do it
              for you.
            </p>
            <p>
              The payments stay, under a label like “Former member 5”, because the other members’
              records depend on them. Anything typed in a reason stays too.
            </p>
          </Topic>
          <Topic title="Your rights">
            <p>
              Jamaica’s Data Protection Act lets you ask what is held about you, have it corrected,
              and object to how it’s used. You can also complain to the Office of the Information
              Commissioner.
            </p>
            <p>
              {contact ? `To ask us, contact ${contact}.` : 'To ask, speak to your banker first.'}
            </p>
          </Topic>
        </>
      }
    >
      <Topic title="This app isn’t a bank">
        <p>
          It keeps a record of your partner. It never holds, sends or receives money. You throw and
          draw between yourselves, in cash or through your own bank or wallet.
        </p>
        <p>
          It isn’t a bank, a credit union or an investment. It doesn’t guarantee that anyone will
          pay, and it can’t get money back for you.
        </p>
      </Topic>
      <Topic title="What we keep">
        <ul>
          <li>Your name, and your phone number if you or your banker add it</li>
          <li>Your hands, slot, throws, draws, references and the reasons people type</li>
          <li>When you accepted the terms, and when things changed</li>
          <li>
            A scrambled mark for each phone and internet connection, to stop people guessing codes
          </li>
          <li>If you turn on reminders, the address your phone gives us to send them to</li>
        </ul>
        <p>
          We don’t ask for bank details or ID. Please don’t type them into a reference or a reason.
        </p>
      </Topic>
      <Topic title="Why we keep it">
        <p>
          Only to run your partner: to show who has thrown, who draws next and what changed. There
          are no adverts or trackers, and we don’t sell your details.
        </p>
      </Topic>
      <Topic title="Who can see it">
        <ul>
          <li>Everyone in your partner sees names, slots, throws, draws and reasons</li>
          <li>Only you and your banker see your phone number and your references</li>
          <li>
            Anyone with the partner code sees the partner’s terms and the banker’s name, but not the
            members
          </li>
        </ul>
      </Topic>
    </Screen>
  );
}
