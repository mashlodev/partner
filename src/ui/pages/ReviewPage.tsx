import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatPartnerCode } from '../../core/codes';
import { links } from '../../shell/links';
import { useSavedPartners } from '../../shell/services';
import { Button, ButtonLink, Card, Icon, Tag } from '../atoms';
import { classes } from '../classes';
import { errorText } from '../copy/errors';
import { Amount, Hint, KVRow, Notice } from '../molecules';
import { Hero, HeroText } from '../organisms';
import { scheduleItems, termsRows } from '../selectors/partner';
import { reviewOf } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { PageTitle, Section, TopBar } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import { KeySheet } from './KeySheet';
import { Schedule } from './Schedule';
import { SetupBar } from './SetupBar';
import styles from './ReviewPage.module.css';

function Review(context: PartnerContext) {
  const { board, code, today, sender } = context;
  const navigate = useNavigate();
  const [hasStarted, setHasStarted] = useState(false);
  const isPhone = useBreakpoint() === 'phone';
  const { partner } = board;
  const { send, busy, error } = sender;
  const key = useSavedPartners().find((p) => p.partnerCode === code)?.bankerKey ?? '';
  const review = reviewOf(board);
  const isReady = review.problems.length === 0;
  const toBoard = () => void navigate(`/p/${code}/board`);

  if (partner.status !== 'draft' && !hasStarted)
    return (
      <MessageScreen
        title="Already started"
        text="This partner is running."
        href={links.board(code)}
        action="Go to the board"
      />
    );
  return (
    <Screen
      title="Review"
      top={
        isPhone ? (
          <TopBar
            title="Review"
            backHref={links.setup(3, code)}
            end={isReady ? 'Ready' : 'Not ready'}
          />
        ) : (
          <>
            <SetupBar step={4} backHref={links.setup(3, code)} name={partner.terms.name} />
            <PageTitle title="Review" text="Check it with your members before you start." />
          </>
        )
      }
      aside={
        <Section title="Who draws when">
          <Schedule items={scheduleItems(board, today)} />
        </Section>
      }
      footer={
        <>
          {isReady ? (
            <Button
              busy={busy}
              onClick={() =>
                void send({ type: 'start' }).then((sent) => {
                  if (sent) setHasStarted(true);
                })
              }
            >
              Start partner
            </Button>
          ) : (
            <ButtonLink href={links.setup(3, code)}>Go back and fix</ButtonLink>
          )}
          <Hint>
            The hand and the fee lock once it starts. You can still change the name, the days, the
            draw order and people’s details.
          </Hint>
        </>
      }
    >
      <Hero align="start">
        <div className={styles.top}>
          <p className={styles.name}>{partner.terms.name}</p>
          {isReady ? (
            <Tag tone="paid">
              <Icon name="check" size={12} />
              Ready to start
            </Tag>
          ) : (
            <Tag>Not ready yet</Tag>
          )}
        </div>
        <div>
          <HeroText>Each draw</HeroText>
          <Amount minor={review.pot} size="display" tone="hero" />
          <HeroText>{review.runs}</HeroText>
        </div>
      </Hero>
      {!isReady && (
        <Notice title="Before you can start">
          {review.problems.map((problem) => (
            <span key={`${problem.field}-${problem.code}`} className={styles.problem}>
              {errorText(problem)}
            </span>
          ))}
        </Notice>
      )}
      {error && <Notice title="The partner didn’t start">{errorText(error)}</Notice>}
      <Card layout="rows">
        {review.checks.map((check) => (
          <div key={check.title} className={styles.check}>
            <span className={classes(styles.mark, check.isDone && styles.done)}>
              <Icon name={check.isDone ? 'check' : 'more'} size={14} />
              <span className="visually-hidden">{check.isDone ? 'Done:' : 'Still to do:'}</span>
            </span>
            <div>
              <p className={styles.title}>{check.title}</p>
              <p className={styles.text}>{check.text}</p>
            </div>
          </div>
        ))}
      </Card>
      <Card layout="rows">
        <dl style={{ margin: 0 }}>
          {termsRows(partner.terms).map((row) => (
            <KVRow key={row.label} {...row} />
          ))}
          <KVRow label="First draw" value={review.firstDraw} />
        </dl>
      </Card>
      {hasStarted && (
        <KeySheet
          title="Save your banker key"
          description={`${partner.terms.name} has started. This key opens the banker view on a new phone. Keep it private, like a bank PIN.`}
          label={`${partner.terms.name} · ${formatPartnerCode(code)}`}
          bankerKey={key}
          done="I’ve saved it. Go to the board"
          onClose={toBoard}
        >
          This phone remembers it too, under Codes &amp; access. You can also make a spare key there
          to leave with someone you trust.
        </KeySheet>
      )}
    </Screen>
  );
}

export const ReviewPage = () => (
  <PartnerScreen bankerOnly>{(context) => <Review {...context} />}</PartnerScreen>
);
