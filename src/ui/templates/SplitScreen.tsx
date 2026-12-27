import type { ReactNode } from 'react';
import { useServices } from '../../shell/services';
import { formatDate } from '../format';
import { BrandPanel } from '../organisms';
import { useBreakpoint } from '../useBreakpoint';
import { Screen } from './Screen';
import styles from './SplitScreen.module.css';

/** Template. What the app is on the left, and one thing to do on the right. For a desktop. */
export function SplitScreen({
  title,
  isBrandHeading = false,
  children,
}: {
  readonly title: string;
  /** Set when nothing on the right is the screen's main heading. */
  readonly isBrandHeading?: boolean;
  readonly children: ReactNode;
}) {
  const { demo, clock } = useServices();
  return (
    <Screen title={title} layout="wide">
      <div className={styles.split}>
        <BrandPanel isHeading={isBrandHeading}>
          {demo && `Sample data · demo date ${formatDate(clock.today(), 'full')}`}
        </BrandPanel>
        <div className={styles.side}>{children}</div>
      </div>
    </Screen>
  );
}

/** Template. A short task with nothing beside it: its own screen, or next to the app on a desktop. */
export function TaskScreen({
  title,
  footer,
  children,
}: {
  readonly title: string;
  readonly footer: ReactNode;
  readonly children: ReactNode;
}) {
  const isDesktop = useBreakpoint() === 'desktop';
  if (!isDesktop)
    return (
      <Screen title={title} footer={footer}>
        {children}
      </Screen>
    );
  return (
    <SplitScreen title={title}>
      {children}
      <div className="stack">{footer}</div>
    </SplitScreen>
  );
}
