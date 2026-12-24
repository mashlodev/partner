import { type FormEvent, useRef, useState } from 'react';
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
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatHands, formatMoney, plural } from '../format';
import { Hint, KVRow } from '../molecules';
import { Hero } from '../organisms';
import { identityDraw, inviteView } from '../selectors/setup';
import { Screen } from '../templates/Screen';
import { PageTitle, TopBar } from '../templates/TopBar';
import styles from './OpenPage.module.css';

/** Step 1: which partner. */
export function OpenPartnerPage() {
  const { port } = useServices();
  const navigate = useNavigate();
  const { run, busy, error, setError } = useRequest();
  const [code, setCode] = useState('');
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
  function submit(event: FormEvent) {
    event.preventDefault();
    if (found) void navigate(`/open/${found.partnerCode}`);
    else if (code.length < 7) setIsShort(true);
    else void check(code);
  }

  return (
    <form noValidate onSubmit={submit}>
      <Screen
        title="Open a partner"
        footer={
          <>
            <Button type="submit" busy={busy}>
              Continue
            </Button>
            <ButtonLink variant="link" href={links.openBanker()}>
              I’m the banker, on a new phone
            </ButtonLink>
          </>
        }
      >
        <TopBar title="Open a partner" backHref={links.home} isHeading={false} />
        <PageTitle
          title="Enter the partner code"
          text="7 letters and numbers, like OFC-7Q2K. Your banker shares it in the group chat."
        />
        <CodeInput
          label="Partner code"
          groups={[3, 4]}
          value={code}
          accepted={found !== null}
          error={
            error ? errorText(error) : isShort ? 'Enter all 7 letters and numbers.' : undefined
          }
          onChange={(next) => {
            setCode(next);
            setFound(null);
            setError(null);
            setIsShort(false);
          }}
          onComplete={(full) => void check(full)}
        />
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
                  <span className={styles.tick}>
                    <Icon name="check" size={16} />
                    <span className="visually-hidden">Found</span>
                  </span>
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
              {inviteView(found).isOpen && (
                <ButtonLink variant="link" href={links.join(found.partnerCode)}>
                  I don’t have a code. Ask to join
                </ButtonLink>
              )}
            </>
          )}
        </div>
      </Screen>
    </form>
  );
}

/** Step 2: which member. */
export function OpenMemberPage() {
  const { pcode = '' } = useParams();
  const { port, device } = useServices();
  const navigate = useNavigate();
  const { run, busy, error, setError } = useRequest();
  const [code, setCode] = useState('');
  const [found, setFound] = useState<Identity | null>(null);
  const [isShort, setIsShort] = useState(false);
  const [preview, setPreview] = useState<PartnerPreview | null>(null);
  const partnerCode = parsePartnerCode(pcode) ?? pcode;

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
  function open() {
    device.savePartner({ partnerCode, memberCode: code, role: 'member' });
    void navigate(`/p/${partnerCode}`);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (found) open();
    else if (code.length < 6) setIsShort(true);
    else void check(code);
  }
  const banker = preview ? firstName(preview.bankerName) : undefined;
  const position = found?.positions[0];

  return (
    <form noValidate onSubmit={submit}>
      <Screen
        title="Enter your member code"
        footer={
          <>
            <Button type="submit" busy={busy}>
              {found ? 'Open my partner' : error ? 'Try again' : 'Continue'}
            </Button>
            {found ? (
              <Button
                variant="link"
                onClick={() => {
                  setCode('');
                  setFound(null);
                }}
              >
                Not {firstName(found.name)}? Re-enter the code
              </Button>
            ) : (
              <ButtonLink
                variant="link"
                target="_blank"
                rel="noopener noreferrer"
                href={whatsApp(
                  `Hi${banker ? ` ${banker}` : ''}, please send me my member code for partner ${formatPartnerCode(partnerCode)}.`,
                )}
              >
                Ask {banker ?? 'the banker'} for my code
              </ButtonLink>
            )}
          </>
        }
      >
        <TopBar
          title={preview?.terms.name ?? 'Open a partner'}
          backHref={links.open}
          isHeading={false}
        />
        <PageTitle
          title="Enter your member code"
          text={`6 letters and numbers. ${banker ?? 'Your banker'} sent it when they added you. It tells the app which member you are.`}
        />
        <CodeInput
          label="Member code"
          groups={[3, 3]}
          value={code}
          accepted={found !== null}
          error={
            error
              ? errorText(error, { banker, partner: preview?.terms.name })
              : isShort
                ? 'Enter all 6 letters and numbers.'
                : undefined
          }
          onChange={(next) => {
            setCode(next);
            setFound(null);
            setError(null);
            setIsShort(false);
          }}
          onComplete={(full) => void check(full)}
        />
        <div role="status" className="stack">
          {found && (
            <>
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
              <Hint icon="smartphone">
                We’ll remember you on this phone, so you won’t need the codes again.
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
      <Screen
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
      </Screen>
    </form>
  );
}
