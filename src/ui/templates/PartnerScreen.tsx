import type { ReactNode } from 'react';
import { Navigate, useParams } from 'react-router';
import type { PlainDate } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import { links } from '../../shell/links';
import {
  type Sender,
  useBoards,
  useSavedPartners,
  useSender,
  useServices,
} from '../../shell/services';
import { Button, ButtonLink } from '../atoms';
import { errorText } from '../copy/errors';
import { Hint, Notice } from '../molecules';
import { bankerFirstName, viewerOf } from '../selectors/partner';
import { OfflineContext, Screen } from './Screen';
import { TopBar } from './TopBar';

export interface PartnerContext {
  readonly board: Board;
  readonly code: string;
  readonly today: PlainDate;
  readonly sender: Sender;
}

/** Shown while something loads. Said aloud, so nobody wonders whether it is stuck. */
export const LoadingScreen = () => (
  <Screen title="Loading">
    <TopBar title="Partner" />
    <p role="status" style={{ textAlign: 'center' }}>
      Loading…
    </p>
  </Screen>
);

/** Something isn't here, or isn't for this person, with one clear way out. */
export function MessageScreen({
  title,
  text,
  href = links.home,
  action = 'Go to Home',
}: {
  readonly title: string;
  readonly text: string;
  readonly href?: string;
  readonly action?: string;
}) {
  return (
    <Screen title={title} footer={<ButtonLink href={href}>{action}</ButtonLink>}>
      <TopBar title={title} />
      <Hint>{text}</Hint>
    </Screen>
  );
}

/**
 * Template. Opens the partner in the address with the codes saved on this phone, and deals with
 * loading, lost connections, changed codes and people who shouldn't be here.
 */
export function PartnerScreen({
  bankerOnly = false,
  children,
}: {
  readonly bankerOnly?: boolean;
  readonly children: (context: PartnerContext) => ReactNode;
}) {
  const { pcode = '' } = useParams();
  const { clock } = useServices();
  const saved = useSavedPartners().filter((p) => p.partnerCode === pcode);
  const [result] = useBoards(saved);
  const sender = useSender(pcode);

  if (!result) return <Navigate to={`/open/${pcode}`} replace />;
  if (result.state === 'loading') return <LoadingScreen />;
  if (result.state === 'refused') {
    const { error, retry } = result;
    const needsCode = error.code === 'CODE_RESET' || error.code === 'CODE_NOT_RECOGNISED';
    const enterCode =
      saved[0]?.role === 'banker' ? links.openBanker(pcode) : links.openMember(pcode);
    return (
      <Screen
        title="Can’t open this partner"
        footer={
          needsCode ? (
            <ButtonLink href={enterCode}>Enter the new code</ButtonLink>
          ) : (
            <Button onClick={retry}>Try again</Button>
          )
        }
      >
        <TopBar title="Can’t open this partner" backHref={links.home} />
        <Notice title="This partner didn’t open">{errorText(error)}</Notice>
      </Screen>
    );
  }

  const { board } = result;
  if (viewerOf(board)?.status === 'requested')
    return (
      <Screen title="Waiting for approval">
        <TopBar title={board.partner.terms.name} backHref={links.home} />
        <Hint icon="user-plus">
          You asked to join. {bankerFirstName(board.partner)} has to approve you before the board
          opens. This screen updates by itself.
        </Hint>
      </Screen>
    );
  if (bankerOnly && board.viewer.role !== 'banker')
    return (
      <MessageScreen
        title="For the banker"
        text={`Only ${bankerFirstName(board.partner)} can use this screen.`}
        href={links.partner(pcode)}
        action="Back to the partner"
      />
    );
  return (
    <OfflineContext.Provider value={result.since ?? null}>
      {children({ board, code: pcode, today: clock.today(), sender })}
    </OfflineContext.Provider>
  );
}
