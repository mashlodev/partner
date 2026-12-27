import type { ButtonHTMLAttributes } from 'react';
import { classes } from '../classes';
import { Icon, type IconName } from './Icon';
import styles from './IconButton.module.css';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  readonly icon: IconName;
  /** What it does, for screen readers and voice control. */
  readonly label: string;
  readonly tone?: 'surface' | 'sunken' | 'hero' | 'ink';
  readonly size?: 'regular' | 'compact';
}

/** Atom. A round link with only an icon to see. */
export function IconLink({
  icon,
  label,
  href,
  tone = 'surface',
}: Pick<IconButtonProps, 'icon' | 'label' | 'tone'> & { readonly href: string }) {
  return (
    <a
      href={href}
      aria-label={label}
      className={classes(styles.button, styles[tone], styles.regular)}
    >
      <Icon name={icon} />
    </a>
  );
}

/** Atom. A round button with only an icon to see. */
export function IconButton({
  icon,
  label,
  tone = 'surface',
  size = 'regular',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      className={classes(styles.button, styles[tone], styles[size], className)}
    >
      <Icon name={icon} size={size === 'compact' ? 16 : 18} />
    </button>
  );
}
