import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { links } from '../../shell/links';
import { Button, Icon, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { formatDate, formatMoney } from '../format';
import { Hint, Notice, OptionGroup } from '../molecules';
import { Hero, HeroText } from '../organisms';
import { bankerFirstName, drawsOf, viewerOf } from '../selectors/partner';
import { swapChoices } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import styles from './SwapPage.module.css';

function SwapForm({ board, code, sender }: PartnerContext) {
  const navigate = useNavigate();
  const me = viewerOf(board);
  const mine = me ? drawsOf(board.partner, me.id).find((d) => !d.hasDrawn) : undefined;
  const choices = mine ? swapChoices(board, mine.position) : [];
  const [chosen, setChosen] = useState(choices[0]?.value ?? '');
  const [reason, setReason] = useState('');
  const { send, busy, error, clearError } = sender;
  const banker = bankerFirstName(board.partner);

  if (!me || !mine || choices.length === 0 || board.partner.status !== 'active')
    return (
      <MessageScreen
        title="No swap to make"
        text="You can swap once the partner has started, for as long as you haven’t drawn."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  const { position } = mine;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = await send({
      type: 'request-swap',
      memberId: me?.id ?? '',
      slots: [position, Number(chosen)],
      reason,
    });
    if (sent) void navigate(`/p/${code}`);
  }
  const isReasonError = error?.code === 'REASON_REQUIRED';

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Screen
        title="Swap your draw"

        top={
          <>
            {' '}
            <TopBar title="Swap your draw" backHref={links.partner(code)} />
          </>
        }
        aside={
          <>
            {' '}
            <TextField
              label="Reason"
              hint={`Shown to them and ${banker}`}
              value={reason}
              error={isReasonError ? errorText(error) : undefined}
              onChange={(event) => {
                setReason(event.currentTarget.value);
                clearError();
              }}
            />
            {error && !isReasonError && (
              <Notice title="Your request wasn’t sent">{errorText(error)}</Notice>
            )}
          </>
        }
        footer={
          <>
            <Button type="submit" busy={busy}>
              Send swap request
            </Button>
            <Hint>
              They have to agree first, then {banker} approves. Nothing changes until everyone says
              yes.
            </Hint>
          </>
        }
      >
        <Hero align="start">
          <div className={styles.mine}>
            <span className={styles.slot}>{String(position).padStart(2, '0')}</span>
            <div className={styles.words}>
              <p className={styles.name}>Your draw · {formatDate(mine.drawDate, 'full')}</p>
              <HeroText>
                {board.partner.terms.name} · {formatMoney(mine.amountMinor)}
              </HeroText>
            </div>
            <Icon name="shuffle" />
          </div>
        </Hero>
        <Section title="Swap with">
          <Hint align="start">Only slots that haven’t drawn yet are listed.</Hint>
          <OptionGroup label="Swap with" options={choices} value={chosen} onChange={setChosen} />
        </Section>
      </Screen>
    </form>
  );
}

export const SwapPage = () => (
  <PartnerScreen>{(context) => <SwapForm {...context} />}</PartnerScreen>
);
