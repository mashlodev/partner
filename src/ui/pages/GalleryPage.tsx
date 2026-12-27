import { type ReactNode, useState } from 'react';
import {
  Avatar,
  Button,
  Card,
  Chips,
  CodeInput,
  ICON_NAMES,
  Icon,
  IconButton,
  Segmented,
  SlotTile,
  StatusChip,
  TextField,
  Toggle,
} from '../atoms';
import {
  Amount,
  HeroAction,
  KVRow,
  ListRow,
  MemberRow,
  Notice,
  OptionGroup,
  Stepper,
} from '../molecules';
import styles from './GalleryPage.module.css';

const HANDS = [
  { value: '1', label: '½' },
  { value: '2', label: '1' },
  { value: '3', label: '1½' },
  { value: '4', label: '2' },
] as const;
const METHODS = [
  { value: 'bank', label: 'Bank transfer' },
  { value: 'lynk', label: 'Lynk' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
] as const;
const FEES = [
  { value: 'none', title: 'No fee', description: 'You run it for free.' },
  {
    value: 'first',
    title: 'Take the first draw',
    description: 'You draw in month 1 in place of a fee.',
  },
  {
    value: 'fixed',
    title: 'Fixed amount per draw',
    description: 'For example J$1,000 from each pot. The draw is smaller by that amount.',
  },
] as const;

const nothing = () => undefined;

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>{title}</h2>
      {children}
    </section>
  );
}

/** Every component in every state, for design review and browser tests. */
export function GalleryPage() {
  const [hands, setHands] = useState<(typeof HANDS)[number]['value']>('2');
  const [method, setMethod] = useState<(typeof METHODS)[number]['value']>('bank');
  const [fee, setFee] = useState<(typeof FEES)[number]['value']>('none');
  const [locked, setLocked] = useState(true);
  const [invite, setInvite] = useState(false);
  const [count, setCount] = useState(12);
  const [code, setCode] = useState('K7M');
  return (
    <main id="main" tabIndex={-1} className={styles.page}>
      <h1 className={styles.title}>Components</h1>
      <p className={styles.note}>Sample data. All names are made up.</p>

      <Section title="Buttons">
        <Button>Send to banker to confirm</Button>
        <Button variant="secondary" icon="message">
          Ask Marcia for my code
        </Button>
        <Button busy>Sending…</Button>
        <Button disabled>Continue</Button>
        <div className={styles.wrap}>
          <Button size="medium" icon="user-plus">
            Add member
          </Button>
          <Button size="medium" variant="secondary" icon="link">
            Invite link
          </Button>
          <Button size="small" icon="check">
            Approve
          </Button>
          <Button variant="link">Add and add another</Button>
        </div>
        <div className={styles.wrap}>
          <IconButton icon="chevron-left" label="Back" />
          <IconButton icon="shuffle" label="Ballot the rest" />
          <IconButton icon="chevron-up" label="Move up" tone="sunken" size="compact" />
          <IconButton icon="chevron-down" label="Move down" tone="sunken" size="compact" disabled />
        </div>
      </Section>

      <Section title="Hero">
        <Card tone="hero">
          <div className={styles.hero}>
            <div className={styles.heroTop}>
              <Avatar name="Alex Lee" tone="hero" />
              <IconButton icon="bell" label="Notices" tone="hero" />
            </div>
            <span className={styles.heroNote}>Next throw · Office Partner</span>
            <Amount minor={1_000_000} size="display" tone="hero" />
            <div className={styles.heroActions}>
              <HeroAction icon="arrow-up-right" label="Throw" primary onClick={nothing} />
              <HeroAction icon="users" label="Board" onClick={nothing} />
              <HeroAction icon="more" label="More" onClick={nothing} />
            </div>
            <Button variant="on-hero">Continue to members</Button>
          </div>
        </Card>
      </Section>

      <Section title="Statuses">
        <div className={styles.wrap}>
          {(['paid', 'pending', 'due', 'late', 'default'] as const).map((status) => (
            <StatusChip key={status} status={status} />
          ))}
        </div>
      </Section>

      <Section title="Partners">
        <ListRow
          icon="users"
          title="Office Partner"
          meta="Banker: Marcia Brown · Draw 7 of 12"
          amount="J$10,000"
          status="due"
          href="#/components"
        />
        <ListRow
          icon="wallet"
          title="Family Pardna"
          meta="You’re the banker · 8 members"
          amount="J$5,000"
          status="paid"
          href="#/components"
        />
        <ListRow
          icon="calendar"
          title="The Very Long Named Greater Portmore Church Sisters Partner 2027"
          meta="Banker: Sis. Jennifer · ½ hand"
          amount="J$4,000"
          status="default"
        />
      </Section>

      <Section title="Board">
        <Card layout="rows">
          <MemberRow
            name="Andre Thompson"
            meta="1 hand · Lynk · 23 Dec"
            amount="J$10,000"
            status="pending"
            onConfirm={nothing}
          />
          <MemberRow
            name="Kemar Williams"
            meta="1 hand · Bank transfer · 20 Dec"
            amount="J$10,000"
            status="paid"
          />
          <MemberRow
            name="Odane Grant"
            meta="½ hand · not thrown yet"
            amount="J$5,000"
            status="due"
          />
          <MemberRow
            name="Rushane Clarke"
            meta="1 hand · November still owed"
            amount="J$10,000"
            status="late"
          />
        </Card>
      </Section>

      <Section title="Terms">
        <Card layout="rows">
          <KVRow label="Hand amount" value="J$10,000" onClick={nothing} />
          <Stepper label="Number of hands" value={count} min={2} max={100} onChange={setCount} />
          <div className={styles.setting}>
            <span>Lock early draws</span>
            <Toggle label="Lock early draws" checked={locked} onChange={setLocked} />
          </div>
          <div className={styles.setting}>
            <span>Text them an invite</span>
            <Toggle label="Text them an invite" checked={invite} onChange={setInvite} />
          </div>
        </Card>
        <Card layout="rows">
          <dl className={styles.list}>
            <KVRow label="Throw due" value="28th of each month" />
            <KVRow label="Grace period" value="3 days" />
          </dl>
        </Card>
        <OptionGroup label="Banker’s fee" options={FEES} value={fee} onChange={setFee} />
      </Section>

      <Section title="Choices">
        <Card>
          <Segmented label="Hands" options={HANDS} value={hands} onChange={setHands} />
        </Card>
        <Card>
          <Chips label="How you paid" options={METHODS} value={method} onChange={setMethod} />
        </Card>
      </Section>

      <Section title="Fields">
        <TextField label="Full name" defaultValue="Devon Edwards" autoComplete="off" />
        <TextField
          label="Phone number"
          hint="Optional · for SMS reminders"
          icon="phone"
          type="tel"
          defaultValue="876-555-0142"
          autoComplete="off"
        />
        <TextField label="Partner name" error="Give the partner a name." autoComplete="off" />
      </Section>

      <Section title="Codes">
        <CodeInput label="Member code" groups={[3, 3]} value={code} onChange={setCode} />
        <CodeInput
          label="Partner code, recognised"
          groups={[3, 4]}
          value="OFC7Q2K"
          onChange={nothing}
          accepted
        />
        <CodeInput
          label="Member code, not recognised"
          groups={[3, 3]}
          value="K7N42Q"
          onChange={nothing}
          error="That code doesn’t match anyone."
        />
        <Notice title="That code doesn’t match anyone in Office Partner 2027.">
          Check each letter with Marcia’s message, or ask her to send it again. 3 tries left, then a
          10-minute pause.
        </Notice>
      </Section>

      <Section title="Slots">
        <div className={styles.wrap}>
          <SlotTile position={1} month="Jan" />
          <SlotTile position={6} month="Jun" state="active" />
          <SlotTile position={12} month="Dec" state="open" />
        </div>
      </Section>

      <Section title="Icons">
        <div className={styles.wrap}>
          {ICON_NAMES.map((name) => (
            <Icon key={name} name={name} size={20} />
          ))}
        </div>
      </Section>
    </main>
  );
}
