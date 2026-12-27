import type { ReactNode } from 'react';
import { Button, ButtonLink, type IconName, IconLink } from '../atoms';
import { classes } from '../classes';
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

/** Template part. The top of a screen beside a rail or sidebar: back, the title, and its actions. */
export function WideHeader({
  title,
  tag,
  text,
  backHref,
  backLabel = 'Back',
  isHeading = true,
  children,
}: Pick<TopBarProps, 'title' | 'backHref' | 'backLabel' | 'isHeading'> & {
  readonly tag?: ReactNode;
  readonly text?: string;
  readonly children?: ReactNode;
}) {
  const Title = isHeading ? 'h1' : 'p';
  return (
    <div className={styles.wide}>
      {backHref !== undefined && <IconLink icon="chevron-left" label={backLabel} href={backHref} />}
      <div className={styles.wideWords}>
        <div className={styles.titleLine}>
          <Title className={styles.wideTitle}>{title}</Title>
          {tag}
        </div>
        {text && <p className={styles.text}>{text}</p>}
      </div>
      {children && <div className={styles.actions}>{children}</div>}
    </div>
  );
}

/** Template part. One action in a wide header. Beside a rail, the lesser ones shrink to an icon. */
export function HeaderAction({
  icon,
  label,
  href,
  onClick,
  primary = false,
  alwaysNamed = primary,
  outside = false,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly href?: string;
  readonly onClick?: () => void;
  readonly primary?: boolean;
  /** Keeps its words beside a rail as well, for when the icon doesn't explain itself. */
  readonly alwaysNamed?: boolean;
  /** Opens another site or app. */
  readonly outside?: boolean;
}) {
  const look = {
    icon,
    size: 'medium',
    variant: primary ? 'primary' : 'secondary',
    className: classes(styles.action, !alwaysNamed && styles.short),
  } as const;
  const words = <span className={styles.actionLabel}>{label}</span>;
  if (href === undefined)
    return (
      <Button {...look} onClick={onClick}>
        {words}
      </Button>
    );
  return (
    <ButtonLink
      {...look}
      href={href}
      {...(outside && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {words}
    </ButtonLink>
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
