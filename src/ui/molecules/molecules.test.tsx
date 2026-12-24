import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { violations } from '../../test/axe';
import {
  Amount,
  HeroAction,
  KVRow,
  ListRow,
  MemberRow,
  Notice,
  OptionGroup,
  Stepper,
} from './index';

describe('Amount', () => {
  it('reads as one amount', () => {
    const { container } = render(<Amount minor={1_000_000} />);
    expect(container).toHaveTextContent(/^J\$10,000\.00$/);
  });
});

describe('ListRow', () => {
  it('is a link when it goes somewhere, named by its text', async () => {
    const { container } = render(
      <ListRow
        icon="users"
        title="Office Partner"
        meta="Banker: Marcia Brown"
        amount="J$10,000"
        status="due"
        href="#/p/OFC7Q2K"
      />,
    );
    expect(
      screen.getByRole('link', { name: /Office Partner.*Marcia Brown.*J\$10,000.*Due/ }),
    ).toHaveAttribute('href', '#/p/OFC7Q2K');
    expect(await violations(container)).toEqual([]);
  });
  it('is plain content when it does nothing', () => {
    render(<ListRow icon="users" title="Office Partner" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('MemberRow', () => {
  const row = { name: 'Andre Thompson', meta: '1 hand · Lynk · 23 Dec', amount: 'J$10,000' };
  it('shows the status', () => {
    render(<MemberRow {...row} status="paid" />);
    expect(screen.getByText('Paid')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('gives the banker a Confirm button that says whose throw it is', async () => {
    const onConfirm = vi.fn();
    const { container } = render(<MemberRow {...row} status="pending" onConfirm={onConfirm} />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm throw from Andre Thompson' }),
    );
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(await violations(container)).toEqual([]);
  });
});

describe('KVRow', () => {
  it('is a term and its value when read-only', async () => {
    const { container } = render(
      <dl>
        <KVRow label="Grace period" value="3 days" />
      </dl>,
    );
    expect(screen.getByRole('term')).toHaveTextContent('Grace period');
    expect(screen.getByRole('definition')).toHaveTextContent('3 days');
    expect(await violations(container)).toEqual([]);
  });
  it('is one button when it can be changed', async () => {
    const onClick = vi.fn();
    const { container } = render(<KVRow label="Grace period" value="3 days" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Grace period 3 days' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(await violations(container)).toEqual([]);
  });
});

const FEES = [
  { value: 'none', title: 'No fee', description: 'You run it for free.' },
  {
    value: 'fixed',
    title: 'Fixed amount per draw',
    description: 'The draw is smaller by that amount.',
  },
] as const;
describe('OptionGroup', () => {
  function Demo() {
    const [fee, setFee] = useState<'none' | 'fixed'>('none');
    return <OptionGroup label="Banker’s fee" options={FEES} value={fee} onChange={setFee} />;
  }
  it('is a radio group whose choices are named and described', async () => {
    const { container } = render(<Demo />);
    const group = screen.getByRole('group', { name: 'Banker’s fee' });
    const fixed = within(group).getByRole('radio', { name: 'Fixed amount per draw' });
    expect(fixed).toHaveAccessibleDescription('The draw is smaller by that amount.');
    await userEvent.tab();
    await userEvent.keyboard('{ArrowDown}');
    expect(fixed).toBeChecked();
    expect(await violations(container)).toEqual([]);
  });
});

describe('HeroAction', () => {
  it('is a link to a screen or a button, named by its label', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <>
        <HeroAction icon="arrow-up-right" label="Throw" href="#/p/X/throw" primary />
        <HeroAction icon="more" label="More" onClick={onClick} />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Throw' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(await violations(container)).toEqual([]);
  });
});

describe('Stepper', () => {
  function Demo({ start = 12 }) {
    const [n, setN] = useState(start);
    return <Stepper label="Number of hands" value={n} min={2} max={100} onChange={setN} />;
  }
  it('goes up and down by one and says the new number', async () => {
    const { container } = render(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'More: Number of hands' }));
    expect(screen.getByRole('status')).toHaveTextContent('13');
    await userEvent.click(screen.getByRole('button', { name: 'Fewer: Number of hands' }));
    expect(screen.getByRole('status')).toHaveTextContent('12');
    expect(await violations(container)).toEqual([]);
  });
  it('stops at its limits without losing keyboard focus', async () => {
    render(<Demo start={3} />);
    const fewer = screen.getByRole('button', { name: 'Fewer: Number of hands' });
    await userEvent.click(fewer);
    await userEvent.click(fewer);
    expect(screen.getByRole('status')).toHaveTextContent('2');
    expect(fewer).toHaveAttribute('aria-disabled', 'true');
    expect(fewer).toHaveFocus();
  });
});

describe('Notice', () => {
  it('announces a problem and what to do about it', async () => {
    const { container } = render(
      <Notice title="That code doesn’t match anyone.">
        3 tries left, then a 10-minute pause.
      </Notice>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'That code doesn’t match anyone.3 tries left',
    );
    expect(await violations(container)).toEqual([]);
  });
});
