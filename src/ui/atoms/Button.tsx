import type { ButtonHTMLAttributes, MouseEvent } from 'react';
import { classes } from '../classes';
import styles from './Button.module.css';
import { Icon, type IconName } from './Icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one main action. link: a quiet extra action. */
  readonly variant?: 'primary' | 'secondary' | 'on-hero' | 'link';
  readonly size?: 'large' | 'medium' | 'small';
  readonly icon?: IconName;
  /** Working on it: ignores more taps but keeps keyboard focus. */
  readonly busy?: boolean;
}

/** Atom. Starts an action. */
export function Button({
  variant = 'primary',
  size = 'large',
  icon,
  busy = false,
  type = 'button',
  className,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy) event.preventDefault();
    else onClick?.(event);
  };
  return (
    <button
      {...rest}
      type={type}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      className={classes(styles.button, styles[variant], styles[size], className)}
      onClick={handleClick}
    >
      {icon && <Icon name={icon} size={size === 'small' ? 12 : 16} />}
      {children}
    </button>
  );
}
