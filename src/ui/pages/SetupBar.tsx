import { Steps } from '../atoms';
import { TopBar } from '../templates/TopBar';

/** The three bars at the top of every setup step. */
export const SetupBar = ({
  step,
  backHref,
}: {
  readonly step: 1 | 2 | 3;
  readonly backHref: string;
}) => (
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
