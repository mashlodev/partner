import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { formatMemberCode, parsePartnerCode } from '../../core/codes';
import { links } from '../../shell/links';
import { useRequest, useServices } from '../../shell/services';
import { Avatar, Button, Card, Chips, Segmented, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName } from '../format';
import { Hint, KVRow, Notice } from '../molecules';
import { Hero, HeroText, Sheet } from '../organisms';
import { termsRows } from '../selectors/partner';
import { inviteView } from '../selectors/setup';
import { LoadingScreen, MessageScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import styles from './PersonalLinkPage.module.css';

export const HAND_CHOICES = [
  { value: '1', label: '½' },
  { value: '2', label: '1' },
  { value: '3', label: '1½' },
  { value: '4', label: '2' },
] as const;
export type HandChoice = (typeof HAND_CHOICES)[number]['value'];

/** The invite: every term first, then who you are, then one button that accepts and asks. */
export function JoinPage() {
  const { pcode = '' } = useParams();
  const { port, device, newId } = useServices();
  const navigate = useNavigate();
  const partnerCode = parsePartnerCode(pcode) ?? pcode;
  const { data: preview } = useQuery({
    queryKey: ['preview', partnerCode],
    queryFn: () => port.previewPartner(partnerCode),
  });
  const { run, busy, error, setError } = useRequest();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [hands, setHands] = useState<HandChoice>('2');
  const [month, setMonth] = useState('any');
  const [issued, setIssued] = useState<string | null>(null);
  const requestId = useRef(newId());

  if (!preview) return <LoadingScreen />;
  if ('error' in preview)
    return (
      <MessageScreen
        title="Invite not found"
        text={errorText(preview.error)}
        href={links.open}
        action="Enter a partner code"
      />
    );
  const { terms } = preview;
  const invite = inviteView(preview);
  const banker = firstName(preview.bankerName);
  if (!invite.isOpen)
    return (
      <MessageScreen
        title="This partner has started"
        text={`${terms.name} isn’t taking new members. If ${banker} already added you, open it with your member code.`}
        href={links.openMember(partnerCode)}
        action="Enter my member code"
      />
    );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const joined = await run(() =>
      port.requestJoin(requestId.current, partnerCode, {
        name,
        ...(phone.trim() && { phone: phone.trim() }),
        halves: Number(hands),
        ...(month !== 'any' && { preferredPeriod: Number(month) }),
      }),
    );
    if (!joined) return;
    device.savePartner({ partnerCode, memberCode: joined.memberCode, role: 'member' });
    setIssued(joined.memberCode);
  }
  const done = () => {
    void navigate(`/p/${partnerCode}`);
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Screen
        title={`Join ${terms.name}`}
        aside={
          <>
            {' '}
            <TextField
              label="Your full name"
              autoComplete="name"
              value={name}
              error={error?.field === 'name' ? errorText(error) : undefined}
              onChange={(event) => {
                setName(event.currentTarget.value);
                setError(null);
              }}
            />
            <TextField
              label="Phone number"
              hint={`Optional · only ${banker} sees it, and you can delete it later`}
              icon="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => {
                setPhone(event.currentTarget.value);
              }}
            />
            <Card>
              <Segmented
                label="How many hands"
                options={HAND_CHOICES}
                value={hands}
                onChange={setHands}
              />
            </Card>
            {invite.months.length > 0 && (
              <Card>
                <Chips
                  label={`Preferred draw month · ${banker} sets the final order`}
                  options={[...invite.months, { value: 'any', label: 'Any' }]}
                  value={month}
                  onChange={setMonth}
                />
              </Card>
            )}
            {error && error.field !== 'name' && (
              <Notice title="Your request wasn’t sent">{errorText(error)}</Notice>
            )}
          </>
        }
        footer={
          <>
            <Button type="submit" busy={busy}>
              Accept terms &amp; ask to join
            </Button>
            <Hint>
              This agrees to the partner’s terms, the <a href={links.privacy}>privacy notice</a>,
              and your details being stored in the United States. Your acceptance is saved with the
              date.
              {terms.lockedSlots > 0 &&
                ` Slots 1–${String(terms.lockedSlots)} are for members who’ve completed a partner.`}
            </Hint>
          </>
        }
      >
        <Hero>
          <TopBar title="Invite" backHref={links.home} closes tone="hero" isHeading={false} />
          <Avatar name={preview.bankerName} tone="hero" />
          <div>
            <HeroText>{preview.bankerName} invited you to</HeroText>
            <h1 className={styles.title}>{terms.name}</h1>
            <HeroText>{invite.summary}</HeroText>
          </div>
        </Hero>
        <Card layout="rows">
          <dl style={{ margin: 0 }}>
            {termsRows(terms).map((row) => (
              <KVRow key={row.label} {...row} />
            ))}
          </dl>
        </Card>
        {issued && (
          <Sheet
            title={`${banker} has your request`}
            description="The board opens here once you’re approved. Keep your member code in case you change phones."
            onClose={done}
          >
            <Card>
              <dl style={{ margin: 0 }}>
                <KVRow label="Your member code" value={formatMemberCode(issued)} />
              </dl>
            </Card>
            <Button onClick={done}>Done</Button>
          </Sheet>
        )}
      </Screen>
    </form>
  );
}
