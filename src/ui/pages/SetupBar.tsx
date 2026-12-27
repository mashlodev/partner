import { links } from '../../shell/links';
import { Icon, Steps, Tag } from '../atoms';
import { classes } from '../classes';
import { HeaderAction, TopBar, WideHeader } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import styles from './SetupBar.module.css';

const STEPS = ['Basics', 'Terms', 'Members & order', 'Review & start'] as const;

interface SetupBarProps {
  readonly step: 1 | 2 | 3 | 4;
  readonly backHref: string;
  readonly name?: string;
}

/** Where someone is in setting up a partner: bars, and the steps by name on a desktop. */
export function SetupBar({ step, backHref, name }: SetupBarProps) {
  const size = useBreakpoint();
  if (size === 'phone')
    return (
      <>
        <TopBar
          title="New partner"
          backHref={backHref}
          isHeading={false}
          end={
            <>
              <span className="visually-hidden">Step </span>
              {String(step)} of 3
            </>
          }
        />
        <Steps total={3} done={step} />
      </>
    );
  return (
    <>
      <WideHeader
        title="New partner"
        tag={<Tag tone="ink">Banker</Tag>}
        text={`${name?.trim() ? `${name} · ` : ''}draft · saved automatically`}
        backHref={backHref}
        isHeading={false}
      >
        <HeaderAction icon="check" label="Save and exit" href={links.home} alwaysNamed />
      </WideHeader>
      {size === 'desktop' ? (
        <ol className={`plain-list ${styles.steps ?? ''}`}>
          {STEPS.map((label, i) => {
            const isDone = i + 1 < step;
            const isCurrent = i + 1 === step;
            return (
              <li
                key={label}
                aria-current={isCurrent ? 'step' : undefined}
                className={classes(styles.step, isCurrent && styles.current)}
              >
                <span className={classes(styles.mark, isDone && styles.done)}>
                  {isDone ? <Icon name="check" size={12} /> : String(i + 1)}
                </span>
                {label}
                {isDone && <span className="visually-hidden">, done</span>}
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          <Steps total={4} done={step} />
          <p className={styles.words}>
            Step {String(step)} of 4 · {STEPS[step - 1]}
          </p>
        </>
      )}
    </>
  );
}
