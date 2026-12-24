import { classes } from '../classes';
import { formatMoney } from '../format';
import styles from './Amount.module.css';

interface AmountProps {
  readonly minor: number;
  readonly size?: 'large' | 'display';
  readonly tone?: 'surface' | 'hero';
}

/** Molecule. A headline amount with its cents quieter than its dollars. */
export function Amount({ minor, size = 'large', tone = 'surface' }: AmountProps) {
  const [dollars, cents] = formatMoney(minor, { cents: true }).split('.');
  return (
    <span className={classes(styles.amount, styles[size], styles[tone])}>
      {dollars}
      <span className={styles.cents}>.{cents}</span>
    </span>
  );
}
