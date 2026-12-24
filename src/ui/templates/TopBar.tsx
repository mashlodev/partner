import type { ReactNode } from 'react';
import { IconLink } from '../atoms';
import styles from './TopBar.module.css';

interface TopBarProps {
  readonly title: string;
  readonly backHref?: string | undefined;
  readonly backLabel?: string;
  readonly closes?: boolean;
  /** Set when the screen has its own larger heading. */
  readonly isHeading?: boolean;
  readonly tone?: 'surface' | 'hero';
  readonly end?: ReactNode;
}

/** Template part. Back, the title, and one more thing. */
export function TopBar({
  title,
  backHref,
  backLabel = 'Back',
  closes = false,
  isHeading = true,
  tone = 'surface',
  end,
}: TopBarProps) {
  const Title = isHeading ? 'h1' : 'p';
  return (
    <div className={styles.bar}>
      <span className={styles.start}>
        {backHref !== undefined && (
          <IconLink
            icon={closes ? 'x' : 'chevron-left'}
            label={closes ? 'Close' : backLabel}
            href={backHref}
            tone={tone}
          />
        )}
      </span>
      <Title className={styles.title}>{title}</Title>
      <span className={styles.end}>{end}</span>
    </div>
  );
}

/** Template part. The large heading under the top bar, with a line about the screen. */
export function PageTitle({
  title,
  text,
  end,
}: {
  readonly title: string;
  readonly text?: string;
  readonly end?: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.words}>
        <h1 className={styles.heading}>{title}</h1>
        {text && <p className={styles.text}>{text}</p>}
      </div>
      {end && <span className={styles.pageEnd}>{end}</span>}
    </div>
  );
}

/** Template part. A heading for one part of a screen. */
export function Section({
  title,
  end,
  children,
}: {
  readonly title: string;
  readonly end?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionTop}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {end}
      </div>
      {children}
    </section>
  );
}
