import { type FormEvent, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import type { CoreError, Fee, Terms } from '../../core/types';
import { links } from '../../shell/links';
import {
  useBoards,
  useRequest,
  useSavedPartners,
  useSender,
  useServices,
} from '../../shell/services';
import { Button, Card, TextField, Toggle } from '../atoms';
import { errorText } from '../copy/errors';
import { formatDate, formatMoney, ordinal, parseMoney, plural } from '../format';
import { Amount, Hint, KVRow, Notice, OptionGroup, Stepper } from '../molecules';
import { Sheet } from '../organisms';
import { DRAW_METHODS, feeText } from '../selectors/partner';
import { type Draft, isDraft, newDraft, potPreview, termsProblems } from '../selectors/setup';
import { LoadingScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { PageTitle } from '../templates/TopBar';
import styles from './NewPartnerPage.module.css';
import { ReviewPage } from './ReviewPage';
import { SetupBar } from './SetupBar';
import { SetupMembersPage } from './SetupMembersPage';

/** Keeps what's been typed on the phone, so leaving halfway loses nothing. */
function useDraft(): readonly [Draft, (change: Partial<Draft>) => void] {
  const { device, clock } = useServices();
  const [draft, setDraft] = useState<Draft>(() => {
    const stored = device.read('draft');
    return isDraft(stored) ? stored : newDraft(clock.today());
  });
  return [
    draft,
    (change) => {
      const next = { ...draft, ...change };
      setDraft(next);
      device.write('draft', next);
    },
  ];
}

function BasicsPage() {
  const navigate = useNavigate();
  const [draft, change] = useDraft();
  const [isChecked, setIsChecked] = useState(false);
  const needs = (text: string) =>
    isChecked && !text.trim() ? errorText({ code: 'NAME_REQUIRED', field: 'name' }) : undefined;
  const { terms, bankerName, bankerHalves } = draft;
  const isThrowing = bankerHalves > 0;
  function submit(event: FormEvent) {
    event.preventDefault();
    setIsChecked(true);
    if (terms.name.trim() && bankerName.trim()) void navigate('/new/2');
  }
  return (
    <form noValidate onSubmit={submit}>
      <Screen
        title="Start a partner"
        top={
          <>
            {' '}
            <SetupBar step={1} backHref={links.home} name={terms.name} />
            <PageTitle
              title="Start a partner"
              text="You’ll be the banker. Set the terms next, then invite members."
            />
          </>
        }
        aside={
          <>
            {' '}
            <Card layout="rows">
              <dl style={{ margin: 0 }}>
                <KVRow label="Currency" value="JMD · Jamaican dollar" />
              </dl>
            </Card>
            <Card layout="rows">
              <div className={styles.setting}>
                <div>
                  <p className={styles.name}>I’m throwing too</p>
                  <p id="throwing" className={styles.text}>
                    Hold hands in this partner as well as running it.
                  </p>
                </div>
                <Toggle
                  label="I’m throwing too"
                  describedBy="throwing"
                  checked={isThrowing}
                  onChange={(checked) => {
                    change({ bankerHalves: checked ? 2 : 0 });
                  }}
                />
              </div>
              {isThrowing && (
                <Stepper
                  label="My hands"
                  value={bankerHalves / 2}
                  min={1}
                  max={4}
                  onChange={(hands) => {
                    change({ bankerHalves: hands * 2 });
                  }}
                />
              )}
            </Card>
            <Hint icon="lock">
              Only people with your invite link can ask to join. You approve everyone.
            </Hint>
          </>
        }
        footer={<Button type="submit">Continue to terms</Button>}
      >
        <TextField
          label="Partner name"
          hint="Such as Office Partner 2027"
          autoComplete="off"
          value={terms.name}
          error={needs(terms.name)}
          onChange={(event) => {
            change({ terms: { ...terms, name: event.currentTarget.value } });
          }}
        />
        <TextField
          label="Your full name"
          hint="Members see this"
          autoComplete="name"
          value={bankerName}
          error={needs(bankerName)}
          onChange={(event) => {
            change({ bankerName: event.currentTarget.value });
          }}
        />
      </Screen>
    </form>
  );
}

const FEES: readonly { value: Fee['kind']; title: string; description: string }[] = [
  { value: 'none', title: 'No fee', description: 'You run it for free.' },
  {
    value: 'first-draw',
    title: 'Take the first draw',
    description: 'You draw in month 1 in place of a fee.',
  },
  {
    value: 'fixed',
    title: 'Fixed amount per draw',
    description: 'For example J$1,000 from each pot. The draw is smaller by that amount.',
  },
  {
    value: 'percent',
    title: 'Percentage per draw',
    description: 'For example 2% of each pot (J$2,400 on J$120,000).',
  },
  {
    value: 'keep-hand',
    title: 'Keep one hand',
    description: 'One hand’s throw each month goes to you.',
  },
];
const FIRST_FEE: Readonly<Record<Fee['kind'], Fee>> = {
  none: { kind: 'none' },
  'first-draw': { kind: 'first-draw' },
  fixed: { kind: 'fixed', amountMinor: 100_000 },
  percent: { kind: 'percent', basisPoints: 200 },
  'keep-hand': { kind: 'keep-hand' },
};

interface FieldsProps {
  readonly terms: Terms;
  readonly onChange: (change: Partial<Terms>) => void;
}

function FeeFields({ terms, onChange }: FieldsProps) {
  const { fee } = terms;
  const [text, setText] = useState(
    fee.kind === 'fixed'
      ? formatMoney(fee.amountMinor).replace('J$', '')
      : fee.kind === 'percent'
        ? String(fee.basisPoints / 100)
        : '',
  );
  const error = termsProblems(terms).find((p) => p.field === 'fee');
  return (
    <>
      <OptionGroup
        label="Banker’s fee"
        options={FEES}
        value={fee.kind}
        onChange={(kind) => {
          onChange({ fee: FIRST_FEE[kind] });
          setText(kind === 'fixed' ? '1,000' : '2');
        }}
      />
      {fee.kind === 'fixed' && (
        <TextField
          label="Amount from each pot"
          inputMode="decimal"
          value={text}
          error={error && errorText(error)}
          onChange={(event) => {
            setText(event.currentTarget.value);
            onChange({
              fee: { kind: 'fixed', amountMinor: parseMoney(event.currentTarget.value) ?? 0 },
            });
          }}
        />
      )}
      {fee.kind === 'percent' && (
        <TextField
          label="Percentage of each pot"
          inputMode="decimal"
          value={text}
          error={error && errorText(error)}
          onChange={(event) => {
            setText(event.currentTarget.value);
            const percent = Number(event.currentTarget.value.replace('%', '') || NaN);
            onChange({
              fee: {
                kind: 'percent',
                basisPoints: Number.isFinite(percent) ? Math.round(percent * 100) : 0,
              },
            });
          }}
        />
      )}
    </>
  );
}

const ORDER_TEXT = {
  banker: 'You set the order. Most bankers put trusted, long-standing members first.',
  request: 'Members pick a preferred month, and you settle any clashes.',
  ballot: 'The app draws the order at random and keeps a record anyone can check.',
  mixed: 'You pin some slots, then the ballot fills the rest.',
} as const;
const ORDERS = (Object.keys(ORDER_TEXT) as (keyof typeof ORDER_TEXT)[]).map((value) => ({
  value,
  title: DRAW_METHODS[value],
  description: ORDER_TEXT[value],
}));

function OrderFields({ terms, onChange }: FieldsProps) {
  return (
    <OptionGroup
      label="Draw order"
      options={ORDERS}
      value={terms.drawMethod}
      onChange={(drawMethod) => {
        onChange({ drawMethod });
      }}
    />
  );
}

/** The most early slots kept for trusted members, when the banker wants that. */
const EARLY_SLOTS = 3;

function EarlyLock({ terms, onChange }: FieldsProps) {
  const slots = Math.min(EARLY_SLOTS, terms.nHands);
  return (
    <div className={styles.setting}>
      <div>
        <p className={styles.name}>Lock early draws</p>
        <p id="lock" className={styles.text}>
          Slots 1–{slots} only go to members who’ve completed a partner, or who you vouch for.
        </p>
      </div>
      <Toggle
        label="Lock early draws"
        describedBy="lock"
        checked={terms.lockedSlots > 0}
        onChange={(checked) => {
          onChange({ lockedSlots: checked ? slots : 0 });
        }}
      />
    </div>
  );
}

type Editing = 'handMinor' | 'startDate' | 'dueDay' | 'drawDay' | 'graceDays' | 'fee' | 'order';

const SHEETS: Readonly<Record<Editing, readonly [title: string, text: string]>> = {
  handMinor: ['Hand amount', 'What one hand throws each month.'],
  startDate: ['Start date', 'The first draw is on the first draw day from this date.'],
  dueDay: ['Throw due', 'The day of the month everyone’s throw is due.'],
  drawDay: ['Draw day', 'The day the pot is paid out. Short months use their last day.'],
  graceDays: ['Grace period', 'Days after the due date before a throw counts as late.'],
  fee: [
    'Banker’s fee',
    'What you get for running the partner. Every member sees this before joining.',
  ],
  order: [
    'Draw order',
    'Who draws in which month. You can’t change the method once the partner starts.',
  ],
};

function TermsSheet({
  editing,
  terms,
  onChange,
  onClose,
}: FieldsProps & { readonly editing: Editing; readonly onClose: () => void }) {
  const [title, text] = SHEETS[editing];
  const [hand, setHand] = useState(formatMoney(terms.handMinor).replace('J$', ''));
  const problem = termsProblems(terms).find((p) => p.field === editing);
  const error = problem && errorText(problem);
  return (
    <Sheet title={title} description={text} onClose={onClose}>
      <form
        noValidate
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!error && !(editing === 'fee' && termsProblems(terms).some((p) => p.field === 'fee')))
            onClose();
        }}
      >
        {editing === 'handMinor' && (
          <TextField
            label="Hand amount in J$"
            inputMode="decimal"
            value={hand}
            error={error}
            onChange={(event) => {
              setHand(event.currentTarget.value);
              onChange({ handMinor: parseMoney(event.currentTarget.value) ?? 0 });
            }}
          />
        )}
        {editing === 'startDate' && (
          <TextField
            label="Start date"
            type="date"
            value={terms.startDate}
            error={error}
            onChange={(event) => {
              onChange({ startDate: event.currentTarget.value });
            }}
          />
        )}
        {(editing === 'dueDay' || editing === 'drawDay' || editing === 'graceDays') && (
          <Card>
            <Stepper
              label={editing === 'graceDays' ? 'Days of grace' : 'Day of the month'}
              value={terms[editing]}
              min={editing === 'graceDays' ? 0 : 1}
              max={editing === 'graceDays' ? 27 : 31}
              onChange={(value) => {
                onChange({ [editing]: value });
              }}
            />
          </Card>
        )}
        {editing === 'fee' && <FeeFields terms={terms} onChange={onChange} />}
        {editing === 'order' && <OrderFields terms={terms} onChange={onChange} />}
        <Button type="submit">Done</Button>
      </form>
    </Sheet>
  );
}

interface TermsFormProps {
  readonly terms: Terms;
  readonly onChange: (terms: Terms) => void;
  readonly onSubmit: () => void;
  readonly busy: boolean;
  readonly error: Parameters<typeof errorText>[0] | null;
}

function TermsForm({ terms, onChange, onSubmit, busy, error }: TermsFormProps) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [problems, setProblems] = useState<readonly CoreError[]>([]);
  const pot = potPreview(terms);
  const row = (key: Editing, label: string, value: string) => (
    <KVRow
      label={label}
      value={value}
      onClick={() => {
        setEditing(key);
      }}
    />
  );
  const change = (next: Partial<Terms>) => {
    const merged = { ...terms, ...next };
    // Fewer hands than locked slots would be a problem nobody could see.
    onChange({ ...merged, lockedSlots: Math.min(merged.lockedSlots, merged.nHands) });
    setProblems([]);
  };
  return (
    <>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const found = termsProblems(terms);
          setProblems(found);
          if (found.length === 0) onSubmit();
        }}
      >
        <Screen
          title="Set the terms"
          top={
            <>
              {' '}
              <SetupBar step={2} backHref={links.newPartner} name={terms.name} />
              <PageTitle
                title="Set the terms"
                text="Members see and accept these before they join. Once the partner starts, only its name, days and draw order can change."
              />
            </>
          }
          aside={
            <>
              {' '}
              <Card layout="rows">
                {row('fee', 'Banker’s fee', feeText(terms.fee))}
                {row('order', 'Draw order', DRAW_METHODS[terms.drawMethod])}
                <EarlyLock terms={terms} onChange={change} />
              </Card>
              <Card tone="hero">
                <div className={styles.pot}>
                  <span>Each draw</span>
                  <Amount minor={pot.minor} tone="hero" />
                </div>
                <p className={styles.potText}>{pot.text}</p>
              </Card>
              {problems.map((problem) => (
                <Notice key={`${problem.field}-${problem.code}`} title="Check the terms">
                  {errorText(problem)}
                </Notice>
              ))}
              {error && <Notice title="The terms weren’t saved">{errorText(error)}</Notice>}
            </>
          }
          footer={
            <>
              <Button type="submit" busy={busy}>
                Continue to members
              </Button>
              <Hint>
                The app keeps the record in the United States and never holds money.{' '}
                <a href={links.privacy}>Privacy and terms</a>
              </Hint>
            </>
          }
        >
          <Card layout="rows">
            {row('handMinor', 'Hand amount', formatMoney(terms.handMinor))}
            <Stepper
              label="Number of hands"
              value={terms.nHands}
              min={2}
              max={100}
              onChange={(nHands) => {
                change({ nHands });
              }}
            />
            <dl style={{ margin: 0 }}>
              <KVRow label="How often" value="Monthly" />
            </dl>
          </Card>
          <Card layout="rows">
            {row(
              'startDate',
              'Start date',
              terms.startDate ? formatDate(terms.startDate, 'full') : 'Choose',
            )}
            {row('dueDay', 'Throw due', `${ordinal(terms.dueDay)} of each month`)}
            {row('drawDay', 'Draw day', `${ordinal(terms.drawDay)} of each month`)}
            {row('graceDays', 'Grace period', plural(terms.graceDays, 'day'))}
          </Card>
        </Screen>
      </form>
      {/* Outside the form: browsers don’t pass on a submit from a form inside a form. */}
      {editing && (
        <TermsSheet
          editing={editing}
          terms={terms}
          onChange={change}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

/** Creates the partner, which gives it a code to invite people with. */
function NewTermsPage() {
  const navigate = useNavigate();
  const { port, device, newId } = useServices();
  const [draft, change] = useDraft();
  const { run, busy, error } = useRequest();
  const requestId = useRef<string | null>(null);
  async function create() {
    requestId.current ??= newId();
    const id = requestId.current;
    const made = await run(() =>
      port.createPartner(id, draft.terms, {
        name: draft.bankerName,
        halves: draft.bankerHalves,
      }),
    );
    if (!made) return;
    device.savePartner({ ...made, role: 'banker' });
    device.write('draft', null);
    void navigate(`/new/3/${made.partnerCode}`, { replace: true });
  }
  if (!draft.terms.name.trim() || !draft.bankerName.trim()) return <Navigate to="/new/1" replace />;
  return (
    <TermsForm
      terms={draft.terms}
      busy={busy}
      error={error}
      onChange={(terms) => {
        change({ terms });
      }}
      onSubmit={() => void create()}
    />
  );
}

/** Changes the terms of a partner that hasn't started. Everyone is asked to accept them again. */
function EditTermsPage() {
  const { pcode = '' } = useParams();
  const navigate = useNavigate();
  const saved = useSavedPartners().filter((p) => p.partnerCode === pcode);
  const [result] = useBoards(saved);
  const { send, busy, error } = useSender(pcode);
  const [changed, setChanged] = useState<Terms | null>(null);
  if (!result || result.state === 'refused') return <Navigate to={`/p/${pcode}`} replace />;
  if (result.state === 'loading') return <LoadingScreen />;
  const { partner, viewer } = result.board;
  if (viewer.role !== 'banker' || partner.status !== 'draft')
    return <Navigate to={`/p/${pcode}`} replace />;
  const next = () => void navigate(`/new/3/${pcode}`);
  return (
    <TermsForm
      terms={changed ?? partner.terms}
      busy={busy}
      error={error}
      onChange={setChanged}
      onSubmit={() => {
        if (!changed) next();
        else
          void send({ type: 'update-terms', terms: changed }).then((sent) => {
            if (sent) next();
          });
      }}
    />
  );
}

export function NewPartnerPage() {
  const { step, pcode } = useParams();
  if (step === '1') return <BasicsPage />;
  if (step === '2') return pcode ? <EditTermsPage /> : <NewTermsPage />;
  if (step === '3' && pcode) return <SetupMembersPage />;
  if (step === '4' && pcode) return <ReviewPage />;
  return <Navigate to="/new/1" replace />;
}
