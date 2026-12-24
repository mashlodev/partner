import { Icon, type IconName } from '../atoms';
import { classes } from '../classes';
import styles from './HeroAction.module.css';
import { Pressable, type PressableProps } from './Pressable';

interface HeroActionProps extends PressableProps {
  readonly icon: IconName;
  readonly label: string;
  readonly primary?: boolean;
}

/** Molecule. A round action with its name below, on the dark hero card. */
export function HeroAction({ icon, label, primary = false, href, onClick }: HeroActionProps) {
  return (
    <Pressable href={href} onClick={onClick} className={styles.action ?? ''}>
      <span className={classes(styles.circle, primary && styles.primary)}>
        <Icon name={icon} size={20} />
      </span>
      {label}
    </Pressable>
  );
}
