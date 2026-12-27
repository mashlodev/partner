import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  formatPartnerCode,
  parseBankerKey,
  parseMemberCode,
  parsePartnerCode,
} from '../../core/codes';
import type { Identity, PartnerPreview } from '../../shell/dataPort';
import { links, whatsApp } from '../../shell/links';
import { useRequest, useServices } from '../../shell/services';
import { Avatar, Button, ButtonLink, Card, CodeInput, Icon } from '../atoms';
import { classes } from '../classes';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatHands, formatMoney, plural } from '../format';
import { Hint, KVRow } from '../molecules';
import { Hero } from '../organisms';
import { identityDraw, inviteView } from '../selectors/setup';
import { Screen } from '../templates/Screen';
import { SplitScreen, TaskScreen } from '../templates/SplitScreen';
import { PageTitle, TopBar } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import styles from './OpenPage.module.css';

/** The partner code: what's typed, and the partner it belongs to. */
function usePartnerCode(initial = '') {
  const { port } = useServices();
  const { run, busy, error, setError } = useRequest();
  const [code, setCode] = useState(initial);
  const [found, setFound] = useState<PartnerPreview | null>(null);
  const [isShort, setIsShort] = useState(false);
  async function check(text: string) {
    const partnerCode = parsePartnerCode(text);
    if (!partnerCode) {
      setError({ code: 'PARTNER_NOT_FOUND', field: 'partnerCode' });
      return;
    }
    setFound(await run(() => port.previewPartner(partnerCode)));
  }
  return {
    found,
    busy,
    check,
    /** What pressing the button does while no partner is found yet. */
    submit: () => {
      if (code.length < 7) setIsShort(true);
      else void check(code);
    },
    field: {
      label: 'Partner code',
      groups: [3, 4],
      value: code,
      accepted: found !== null,
      error: error ? errorText(error) : isShort ? 'Enter all 7 letters and numbers.' : undefined,
      onChange: (next: string) => {
        setCode(next);
        setFound(null);
        setError(null);
        setIsShort(false);
      },
      onComplete: (full: string) => void check(full),
    },
  };
}

/** The member code: what's typed, and who it belongs to in that partner. */
function useMemberCode(partnerCode: string) {
  const { port, device } = useServices();
  const navigate = useNavigate();
  const { run, busy, error, setError } = useRequest();
  const [code, setCode] = useState('');
  const [found, setFound] = useState<Identity | null>(null);
  const [isShort, setIsShort] = useState(false);
  const [preview, setPreview] = useState<PartnerPreview | null>(null);
  const banker = preview ? firstName(preview.bankerName) : undefined;

  async function check(text: string) {
    // The name of the partner makes the wrong-code message clearer. Its absence doesn't matter.
    const about = preview ?? (await port.previewPartner(partnerCode));
    if (!('error' in about)) setPreview(about);
    const memberCode = parseMemberCode(text);
    if (!memberCode) {
      setError({ code: 'CODE_NOT_RECOGNISED', field: 'memberCode' });
      return;
    }
    setFound(await run(() => port.identify(partnerCode, memberCode)));
  }
  const clear = () => {
    setCode('');
    setFound(null);
    setError(null);
    setIsShort(false);
  };
  return {
    found,
    busy,
    banker,
    partnerName: preview?.terms.name,
    hasError: error !== null,
    /** For starting again, such as after the partner code changes. */
    clear: () => {
      clear();
      setPreview(null);
    },
    retype: clear,
    submit: () => {
      if (found) {
        device.savePartner({ partnerCode, memberCode: code, role: 'member' });
        void navigate(`/p/${partnerCode}`);
      } else if (code.length < 6) setIsShort(true);
      else void check(code);
    },
    field: {
      label: 'Member code',
      groups: [3, 3],
      value: code,
      accepted: found !== null,
      error: error
        ? errorText(error, { banker, partner: preview?.terms.name })
        : isShort
          ? 'Enter all 6 letters and numbers.'
          : undefined,
      onChange: (next: string) => {
        setCode(next);
        setFound(null);
        setError(null);
        setIsShort(false);
      },
      onComplete: (full: string) => void check(full),
    },
  };
}

const askFor = (partnerCode: string, banker: string | undefined) =>
  whatsApp(
    `Hi${banker ? ` ${banker}` : ''}, please send me my member code for partner ${formatPartnerCode(partnerCode)}.`,
  );

const Found = () => (
  <span className={styles.tick}>
    <Icon name="check" size={16} />
    <span className="visually-hidden">Found</span>
  </span>
);

function FoundMember({ found }: { readonly found: Identity }) {
  const position = found.positions[0];
  return (
    <Hero align="start">
      <div className={styles.found}>
        <Avatar name={found.name} tone="hero" />
        <div className={styles.words}>
          <p className={styles.name}>You’re {found.name}</p>
          <p className={styles.heroMeta}>
            {position === undefined
              ? 'Waiting for a slot'
              : `Slot ${String(position)} · ${identityDraw(found.preview, position, found.halves).date} · ${formatHands(found.halves)}`}
          </p>
        </div>
        <span className={styles.solidTick}>
          <Icon name="check" size={16} />
        </span>
      </div>
    </Hero>
  );
}

const AskToJoin = ({ found }: { readonly found: PartnerPreview }) =>
  inviteView(found).isOpen && (
    <ButtonLink variant="link" href={links.join(found.partnerCode)}>
      I don’t have a code. Ask to join
    </ButtonLink>
  );

/** Both codes on one card, where there is room for them. */
function OpenSplit({ initial }: { readonly initial?: string | undefined }) {
  const partner = usePartnerCode(initial);
  const { found } = partner;
  const member = useMemberCode(found?.partnerCode ?? '');
  const hasChecked = useRef(false);
  useEffect(() => {
    // The code came with the address, so look it up without being asked.
    if (initial === undefined || hasChecked.current) return;
    hasChecked.current = true;
    void partner.check(initial);
  });

  return (
    <SplitScreen title="Open a partner">
      <form
        noValidate
        className={styles.both}
        onSubmit={(event) => {
          event.preventDefault();
          if (found) member.submit();
          else partner.submit();
        }}
      >
        <h1 className={styles.heading}>Open a partner</h1>
        <p className={styles.meta}>
          Enter the codes from your banker, or tap the personal link they sent you.
        </p>
        <p className={styles.boxLabel}>Partner code</p>
        <CodeInput
          {...partner.field}
          onChange={(next) => {
            partner.field.onChange(next);
            member.clear();
          }}
        />
        <div role="status">
          {found && (
            <div className={classes(styles.found, styles.strip)}>
              <Icon name="users" />
              <div className={styles.words}>
                <p className={styles.name}>{found.terms.name}</p>
                <p className={styles.meta}>
                  Banker: {found.bankerName} · {formatMoney(found.terms.handMinor)} ·{' '}
                  {plural(found.terms.nHands, 'hand')}
                </p>
              </div>
              <Found />
            </div>
          )}
        </div>
        <p className={styles.boxLabel}>Your member code</p>
        <CodeInput {...member.field} />
        <div role="status">{member.found && <FoundMember found={member.found} />}</div>
        <Button type="submit" busy={partner.busy || member.busy}>
          Open my partner
        </Button>
        <div className={styles.others}>
          {found && !member.found && <AskToJoin found={found} />}
          {found && member.hasError && (
            <ButtonLink
              variant="link"
              target="_blank"
              rel="noopener noreferrer"
              href={askFor(found.partnerCode, member.banker)}
            >
              Ask {member.banker ?? 'the banker'} for my code
            </ButtonLink>
          )}
          <ButtonLink variant="link" href={links.newPartner}>
            Start my own partner instead
          </ButtonLink>
          <ButtonLink variant="link" href={links.openBanker()}>
            I’m the banker, on a new device
          </ButtonLink>
          <ButtonLink variant="link" href={links.home}>
            Back to Home
          </ButtonLink>
        </div>
      </form>
      <Hint icon="lock">Saved on this device after the first time. No account, no password.</Hint>
    </SplitScreen>
  );
}

/** Step 1: which partner. */
export function OpenPartnerPage() {
  const isDesktop = useBreakpoint() === 'desktop';
  return isDesktop ? <OpenSplit /> : <PartnerStep />;
}

/** Step 2: which member. */
export function OpenMemberPage() {
  const { pcode = '' } = useParams();
  const isDesktop = useBreakpoint() === 'desktop';
  const partnerCode = parsePartnerCode(pcode) ?? pcode;
  return isDesktop ? <OpenSplit initial={partnerCode} /> : <MemberStep partnerCode={partnerCode} />;
}

function PartnerStep() {
  const navigate = useNavigate();
  const { found, busy, submit, field } = usePartnerCode();
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (found) void navigate(`/open/${found.partnerCode}`);
        else submit();
      }}
    >
      <Screen
        title="Open a partner"
        footer={
          <>
            <Button type="submit" busy={busy}>
              Continue
            </Button>
            <ButtonLink variant="link" href={links.openBanker()}>
              I’m the banker, on a new device
            </ButtonLink>
          </>
        }
      >
        <TopBar title="Open a partner" backHref={links.home} isHeading={false} />
        <PageTitle
          title="Enter the partner code"
          text="7 letters and numbers, like OFC-7Q2K. Your banker shares it in the group chat."
        />
        <CodeInput {...field} />
        <div role="status" className="stack">
          {found && (
            <>
              <Card>
                <div className={styles.found}>
                  <span className={styles.tile}>
                    <Icon name="users" />
                  </span>
                  <div className={styles.words}>
                    <p className={styles.name}>{found.terms.name}</p>
                    <p className={styles.meta}>Banker: {found.bankerName}</p>
                  </div>
                  <Found />
                </div>
                <dl className={styles.facts}>
                  <KVRow
                    label="Hand"
                    value={`${formatMoney(found.terms.handMinor)} · ${plural(found.terms.nHands, 'hand')}`}
                  />
                  <KVRow
                    label={found.status === 'draft' ? 'Starts' : 'Started'}
                    value={formatDate(found.terms.startDate, 'full')}
                  />
                </dl>
              </Card>
              <Hint icon="lock">
                Only the partner’s name and terms show for now. The board opens after you enter your
                own member code.
              </Hint>
              <AskToJoin found={found} />
            </>
          )}
        </div>
      </Screen>
    </form>
  );
}

function MemberStep({ partnerCode }: { readonly partnerCode: string }) {
  const { found, busy, banker, partnerName, hasError, retype, submit, field } =
    useMemberCode(partnerCode);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Screen
        title="Enter your member code"
        footer={
          <>
            <Button type="submit" busy={busy}>
              {found ? 'Open my partner' : hasError ? 'Try again' : 'Continue'}
            </Button>
            {found ? (
              <Button variant="link" onClick={retype}>
                Not {firstName(found.name)}? Re-enter the code
              </Button>
            ) : (
              <ButtonLink
                variant="link"
                target="_blank"
                rel="noopener noreferrer"
                href={askFor(partnerCode, banker)}
              >
                Ask {banker ?? 'the banker'} for my code
              </ButtonLink>
            )}
          </>
        }
      >
        <TopBar title={partnerName ?? 'Open a partner'} backHref={links.open} isHeading={false} />
        <PageTitle
          title="Enter your member code"
          text={`6 letters and numbers. ${banker ?? 'Your banker'} sent it when they added you. It tells the app which member you are.`}
        />
        <CodeInput {...field} />
        <div role="status" className="stack">
          {found && (
            <>
              <FoundMember found={found} />
              <Hint icon="smartphone">
                We’ll remember you on this device, so you won’t need the codes again.
              </Hint>
            </>
          )}
        </div>
      </Screen>
    </form>
  );
}

/** For a banker on a new phone. */
export function OpenBankerPage() {
  const { pcode = '' } = useParams();
  const { port, device, newId } = useServices();
  const navigate = useNavigate();
  const { run, busy, error, setError } = useRequest();
  const [code, setCode] = useState(pcode);
  const [key, setKey] = useState('');
  const swapId = useRef(newId());
  const [isShort, setIsShort] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const partnerCode = parsePartnerCode(code);
    const bankerKey = parseBankerKey(key);
    if (!partnerCode || !bankerKey) {
      setIsShort(true);
      return;
    }
    const opened = await run(async () => {
      const board = await port.getBoard({ partnerCode, bankerKey });
      if (!('error' in board)) return { bankerKey };
      // A spare key opens nothing itself. It is swapped for a new banker key.
      return board.error.code === 'SPARE_KEY'
        ? port.useSpareKey(swapId.current, partnerCode, bankerKey)
        : board;
    });
    if (!opened) return;
    device.savePartner({ partnerCode, bankerKey: opened.bankerKey, role: 'banker' });
    void navigate(`/p/${partnerCode}/codes`);
  }
  const clear = () => {
    setError(null);
    setIsShort(false);
  };
  const isCodeError = error?.field === 'partnerCode';

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <TaskScreen
        title="Open as the banker"
        footer={
          <Button type="submit" busy={busy}>
            Open the banker view
          </Button>
        }
      >
        <TopBar title="Open a partner" backHref={links.open} isHeading={false} />
        <PageTitle
          title="Open as the banker"
          text="Use the partner code and the banker key you saved when you started the partner."
        />
        <p className={styles.fieldLabel}>Partner code</p>
        <CodeInput
          label="Partner code"
          groups={[3, 4]}
          value={code}
          error={
            isCodeError
              ? errorText(error)
              : isShort && !parsePartnerCode(code)
                ? 'Enter all 7 letters and numbers.'
                : undefined
          }
          onChange={(next) => {
            setCode(next);
            clear();
          }}
        />
        <p className={styles.fieldLabel}>Banker key</p>
        <CodeInput
          label="Banker key"
          groups={[4, 4, 4]}
          value={key}
          error={
            error && !isCodeError
              ? errorText(error)
              : isShort && !parseBankerKey(key)
                ? 'Enter all 12 letters and numbers.'
                : undefined
          }
          onChange={(next) => {
            setKey(next);
            clear();
          }}
        />
        <Hint icon="lock">
          A spare key works here too, once. You’ll get a new banker key, and the old one stops
          working.
        </Hint>
        <ButtonLink variant="secondary" href={links.lostKey(parsePartnerCode(code) ?? undefined)}>
          I’ve lost my banker key
        </ButtonLink>
      </TaskScreen>
    </form>
  );
}
