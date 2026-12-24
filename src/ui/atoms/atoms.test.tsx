import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { violations } from '../../test/axe';
import {
  Avatar,
  Button,
  CodeInput,
  Icon,
  IconButton,
  ICON_NAMES,
  Segmented,
  SlotTile,
  StatusChip,
  TextField,
  Toggle,
  Chips,
} from './index';

describe('Icon', () => {
  it('has every icon in the design, and is hidden from screen readers', () => {
    expect(ICON_NAMES).toHaveLength(38);
    const { container } = render(<Icon name="check" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Button', () => {
  it('is a real button that does not submit forms by accident', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <Button icon="link" onClick={onClick}>
        Invite link
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Invite link' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(await violations(container)).toEqual([]);
  });
  it('ignores taps when disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });
  it('ignores taps while busy, but keeps focus and says so', async () => {
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveFocus();
  });
  it('does not submit a form while busy', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => {
      e.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" busy>
          Send
        </Button>
      </form>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('IconButton', () => {
  it('has a name even though it shows only an icon', async () => {
    const { container } = render(<IconButton icon="chevron-left" label="Back" />);
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

describe('StatusChip', () => {
  it.each([
    ['paid', 'Paid'],
    ['pending', 'Pending'],
    ['due', 'Due'],
    ['late', 'Late'],
    ['default', 'In default'],
  ] as const)(
    '%s says "%s" and shows an icon, so colour is never the only sign',
    (status, text) => {
      const { container } = render(<StatusChip status={status} />);
      expect(container).toHaveTextContent(text);
      expect(container.querySelector('[data-icon]')).not.toBeNull();
    },
  );
});

describe('Avatar', () => {
  it('shows initials without reading them out, because the name is beside it', () => {
    render(<Avatar name="Kemar Williams" />);
    expect(screen.getByText('KW')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('SlotTile', () => {
  it('shows a two-digit slot and its month', () => {
    const { container } = render(<SlotTile position={7} month="Mar" />);
    expect(container).toHaveTextContent('07Mar');
  });
});

function ToggleDemo({ disabled = false }) {
  const [on, setOn] = useState(false);
  return <Toggle label="Lock early draws" checked={on} onChange={setOn} disabled={disabled} />;
}
describe('Toggle', () => {
  it('turns on and off with a tap, Space or Enter', async () => {
    const { container } = render(<ToggleDemo />);
    const toggle = screen.getByRole('switch', { name: 'Lock early draws' });
    expect(toggle).not.toBeChecked();
    await userEvent.tab();
    expect(toggle).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(toggle).toBeChecked();
    await userEvent.keyboard('{Enter}');
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(await violations(container)).toEqual([]);
  });
  it('does nothing when disabled', async () => {
    render(<ToggleDemo disabled />);
    await userEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('switch')).not.toBeChecked();
  });
});

const HANDS = [
  { value: '1', label: '½' },
  { value: '2', label: '1' },
  { value: '3', label: '1½' },
] as const;
describe.each([
  ['Segmented', Segmented],
  ['Chips', Chips],
] as const)('%s', (_, Group) => {
  function Demo() {
    const [value, setValue] = useState<'1' | '2' | '3'>('2');
    return <Group label="Hands" options={HANDS} value={value} onChange={setValue} />;
  }
  it('is one named group with one tab stop, and arrows move the choice', async () => {
    const { container } = render(
      <>
        <Demo />
        <button>After</button>
      </>,
    );
    expect(screen.getByRole('group', { name: 'Hands' })).toBeInTheDocument();
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: '1' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: '1½' })).toBeChecked();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('radio', { name: '½' })).toBeChecked();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    expect(await violations(container)).toEqual([]);
  });
  it('chooses by tapping the text', async () => {
    render(<Demo />);
    await userEvent.click(screen.getByText('1½'));
    expect(screen.getByRole('radio', { name: '1½' })).toBeChecked();
  });
});

function CodeDemo({ error, onComplete }: { error?: string; onComplete?: (code: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <>
      <CodeInput
        label="Member code"
        groups={[3, 3]}
        value={code}
        onChange={setCode}
        error={error}
        onComplete={onComplete}
      />
      <output>{code}</output>
    </>
  );
}
describe('CodeInput', () => {
  it('is one text field, so typing, deleting and screen readers work as usual', async () => {
    const { container } = render(<CodeDemo />);
    const input = screen.getByRole('textbox', { name: 'Member code' });
    await userEvent.type(input, 'k7m');
    expect(screen.getByRole('status')).toHaveTextContent('K7M');
    await userEvent.keyboard('{Backspace}');
    expect(screen.getByRole('status')).toHaveTextContent('K7');
    expect(await violations(container)).toEqual([]);
  });
  it('takes a pasted code with its dash, spaces and small letters', async () => {
    const onComplete = vi.fn();
    render(<CodeDemo onComplete={onComplete} />);
    await userEvent.click(screen.getByRole('textbox'));
    await userEvent.paste(' k7m-42q ');
    expect(screen.getByRole('status')).toHaveTextContent('K7M42Q');
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('K7M42Q');
  });
  it('stops at the end of the code', async () => {
    render(<CodeDemo />);
    await userEvent.type(screen.getByRole('textbox'), 'K7M42QXYZ');
    expect(screen.getByRole('status')).toHaveTextContent('K7M42Q');
  });
  it('keeps the cursor in place when a character in the middle is corrected', async () => {
    render(<CodeDemo />);
    const input = screen.getByRole<HTMLInputElement>('textbox');
    await userEvent.type(input, 'K742Q');
    // A small letter is rewritten as a capital, which would otherwise send the cursor to the end.
    await userEvent.type(input, 'm', { initialSelectionStart: 2, initialSelectionEnd: 2 });
    expect(input).toHaveValue('K7M42Q');
    expect(input.selectionStart).toBe(3);
  });
  it('shows each character in its own box, with a dash between groups', async () => {
    const { container } = render(<CodeDemo />);
    await userEvent.type(screen.getByRole('textbox'), 'K7');
    expect([...container.querySelectorAll('[data-box]')].map((b) => b.textContent)).toEqual([
      'K',
      '7',
      '',
      '',
      '',
      '',
    ]);
    expect(container.querySelectorAll('[data-dash]')).toHaveLength(1);
  });
  it('ties the error to the field and announces it', async () => {
    const { container } = render(<CodeDemo error="That code doesn’t match anyone." />);
    const input = screen.getByRole('textbox');
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription('That code doesn’t match anyone.');
    expect(screen.getByRole('alert')).toHaveTextContent('That code doesn’t match anyone.');
    expect(await violations(container)).toEqual([]);
  });
});

describe('TextField', () => {
  it('names the field and reads its hint', async () => {
    const { container } = render(
      <TextField
        label="Phone number"
        hint="Optional · for SMS reminders"
        icon="phone"
        type="tel"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Phone number' });
    expect(input).toHaveAccessibleDescription('Optional · for SMS reminders');
    await userEvent.type(input, '876');
    expect(input).toHaveValue('876');
    expect(await violations(container)).toEqual([]);
  });
  it('reads the error with the hint when something is wrong', async () => {
    const { container } = render(
      <TextField label="Full name" hint="As on the board" error="Enter a name." />,
    );
    const input = screen.getByRole('textbox');
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription('As on the board Enter a name.');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
    expect(await violations(container)).toEqual([]);
  });
});
