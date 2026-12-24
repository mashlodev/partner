import { classes } from '../classes';
import { initials } from '../format';
import styles from './Avatar.module.css';

interface AvatarProps {
  readonly name: string;
  readonly tone?: 'surface' | 'hero';
}

/** Atom. A member's initials. Hidden from screen readers because the name is always beside it. */
export function Avatar({ name, tone = 'surface' }: AvatarProps) {
  return (
    <span aria-hidden="true" className={classes(styles.avatar, styles[tone])}>
      {initials(name)}
    </span>
  );
}
