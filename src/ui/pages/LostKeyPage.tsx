import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { formatPartnerCode, parsePartnerCode } from '../../core/codes';
import type { PortFailure } from '../../shell/dataPort';
import { links } from '../../shell/links';
import { useRequest, useServices } from '../../shell/services';
import { Button, Card, CodeInput } from '../atoms';
import { errorText } from '../copy/errors';
import { plural } from '../format';
import { Hint, Notice } from '../molecules';
import { Hero, HeroText } from '../organisms';
import { TaskScreen } from '../templates/SplitScreen';
import { PageTitle, TopBar } from '../templates/TopBar';
import styles from './LostKeyPage.module.css';

interface Asking {
  readonly id: string;
  readonly partnerCode: string;
}
const isAsking = (value: unknown): value is Asking =>
  typeof value === 'object' && value !== null && 'id' in value && 'partnerCode' in value;

/** A pause for too many tries passes, and the request and its approvals are still there. */
const hasEnded = (answer: object) =>
  'error' in answer && (answer as PortFailure).error.code !== 'TOO_MANY_TRIES';

/** Waits for the members, then opens the banker view. Closing the app in between is fine. */
function Waiting({ asking, onStop }: { readonly asking: Asking; readonly onStop: () => void }) {
  const { port, device } = useServices();
  const navigate = useNavigate();
  const { id, partnerCode } = asking;
  const { data, error, refetch } = useQuery({
    queryKey: ['new key', partnerCode, id],
    queryFn: () => port.collectKey(id, partnerCode),
    retry: false,
    refetchInterval: (query) => {
      const last = query.state.data;
      return last && ('bankerKey' in last || hasEnded(last)) ? false : 10_000;
    },
  });
  const bankerKey = data && 'bankerKey' in data ? data.bankerKey : undefined;

  useEffect(() => {
    if (bankerKey === undefined) return;
    device.savePartner({ partnerCode, bankerKey, role: 'banker' });
    device.write('asking', null);
    void navigate(`/p/${partnerCode}/codes`, { replace: true });
  }, [bankerKey, device, navigate, partnerCode]);

  const problem = data && 'error' in data ? data.error : null;
  return (
    <TaskScreen
      title="Waiting for your members"
      footer={
        data && hasEnded(data) ? (
          <Button onClick={onStop}>Start again</Button>
        ) : (
          <Button variant="secondary" onClick={onStop}>
            Stop asking on this phone
          </Button>
        )
      }
    >
      <TopBar title="Lost banker key" backHref={links.home} isHeading={false} />
      <PageTitle
        title="Waiting for your members"
        text={`Partner ${formatPartnerCode(partnerCode)}`}
      />
      {problem && (
        <Notice
          title={
            problem.code === 'TOO_MANY_TRIES'
              ? 'We can’t check for approvals yet'
              : 'You can’t get a key this way now'
          }
        >
          {errorText(problem)}
        </Notice>
      )}
      {!problem && error && (
        <Notice title="We couldn’t connect">
          We’ll keep trying.{' '}
          <Button variant="link" size="small" onClick={() => void refetch()}>
            Try now
          </Button>
        </Notice>
      )}
      {data && 'number' in data && (
        <>
          <Hero>
            <HeroText>Your check number</HeroText>
            <p className={styles.number}>{data.number}</p>
            <p role="status" className={styles.count}>
              {data.approvals} of {plural(data.needed, 'approval')}
            </p>
          </Hero>
          <Card>
            <ol className={styles.steps}>
              <li>Call your members and tell them this number.</li>
              <li>They open the partner and choose “Someone needs a new banker key”.</li>
              <li>When enough of them approve, the banker view opens here.</li>
            </ol>
          </Card>
          <Hint icon="smartphone">
            Keep using this phone. You can close the app and come back. The request ends after 3
            days.
          </Hint>
        </>
      )}
    </TaskScreen>
  );
}

/** For a banker with no phone, no key and no spare: the members can give them a new key. */
export function LostKeyPage() {
  const { pcode = '' } = useParams();
  const { port, device, newId } = useServices();
  const { run, busy, error, setError } = useRequest();
  const [id] = useState(newId);
  const [code, setCode] = useState(pcode);
  const [isShort, setIsShort] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(() => {
    const kept = device.read('asking');
    return isAsking(kept) ? kept : null;
  });

  if (asking)
    return (
      <Waiting
        asking={asking}
        onStop={() => {
          device.write('asking', null);
          setAsking(null);
        }}
      />
    );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const partnerCode = parsePartnerCode(code);
    if (!partnerCode) {
      setIsShort(true);
      return;
    }
    if (!(await run(() => port.askForKey(id, partnerCode)))) return;
    const next = { id, partnerCode };
    device.write('asking', next);
    setAsking(next);
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <TaskScreen
        title="Lost banker key"
        footer={
          <Button type="submit" busy={busy}>
            Ask my members
          </Button>
        }
      >
        <TopBar title="Lost banker key" backHref={links.openBanker()} isHeading={false} />
        <PageTitle
          title="Lost banker key"
          text="Your members can approve a new one. At least half of those using the app, and never fewer than two, have to agree."
        />
        <CodeInput
          label="Partner code"
          groups={[3, 4]}
          value={code}
          error={
            error?.code === 'PARTNER_NOT_FOUND'
              ? errorText(error)
              : isShort && !parsePartnerCode(code)
                ? 'Enter all 7 letters and numbers.'
                : undefined
          }
          onChange={(next) => {
            setCode(next);
            setError(null);
            setIsShort(false);
          }}
        />
        {error && error.code !== 'PARTNER_NOT_FOUND' && (
          <Notice title="Your members weren’t asked">{errorText(error)}</Notice>
        )}
        <Hint icon="key">
          Did you leave a spare key with someone? Go back and enter that instead. It works straight
          away.
        </Hint>
        <Hint icon="alert">
          The old key stops working when you get a new one, and everyone sees it in the activity
          log.
        </Hint>
      </TaskScreen>
    </form>
  );
}
