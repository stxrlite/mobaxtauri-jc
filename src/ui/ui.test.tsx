import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { computeFloatingPosition } from './floating';
import { Dialog } from './Dialog';
import { Select } from './Select';
import { Tabs } from './Tabs';
import { Toaster } from './Toast';
import { toaster } from './toaster';
import { Switch } from './Toggle';
import { Field } from './Field';
import { Input } from './Input';

describe('computeFloatingPosition', () => {
  const viewport = { width: 800, height: 600 };
  const floating = { width: 100, height: 40 };

  it('places below the anchor and aligns the start edge', () => {
    const anchor = { top: 100, left: 50, width: 80, height: 20 };
    expect(computeFloatingPosition(anchor, floating, 'bottom-start', viewport, 4)).toEqual({
      top: 124,
      left: 50,
      placement: 'bottom-start',
    });
  });

  it('flips to the top when the bottom would overflow', () => {
    const anchor = { top: 570, left: 50, width: 80, height: 20 };
    const position = computeFloatingPosition(anchor, floating, 'bottom', viewport, 4);
    expect(position.placement).toBe('top');
    expect(position.top).toBe(526);
  });

  it('clamps inside the viewport horizontally', () => {
    const anchor = { top: 100, left: 780, width: 10, height: 20 };
    expect(computeFloatingPosition(anchor, floating, 'bottom', viewport).left).toBe(692);
  });
});

describe('Select', () => {
  const options = [
    { value: 'one', label: 'One' },
    { value: 'two', label: 'Two', disabled: true },
    { value: 'three', label: 'Three' },
  ] as const;

  function Harness({ onChange }: { onChange: (value: string) => void }) {
    const [value, setValue] = useState<string>('one');
    return (
      <Select
        aria-label="Number"
        value={value}
        options={[...options]}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }

  it('opens with the keyboard, skips disabled options, and selects', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Number' });
    expect(trigger).toHaveTextContent('One');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('three');
    expect(trigger).toHaveTextContent('Three');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('selects an option by click', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Number' }));
    fireEvent.click(screen.getByRole('option', { name: 'Three' }));
    expect(onChange).toHaveBeenCalledWith('three');
  });
});

describe('Dialog', () => {
  it('labels itself with the title and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Rename" description="Pick a name">
        <input aria-label="Name" />
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Rename' });
    expect(dialog).toHaveAccessibleDescription('Pick a name');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores Escape when not dismissible', () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Host key" dismissible={false} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  });

  it('keeps focus inside when the parent passes a new onClose each render', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { rerender } = render(
      <Dialog open onClose={() => undefined} title="Rename">
        <input aria-label="Name" data-autofocus />
      </Dialog>,
    );
    const input = screen.getByLabelText('Name');
    await waitFor(() => expect(input).toHaveFocus());
    rerender(
      <Dialog open onClose={() => undefined} title="Rename">
        <input aria-label="Name" data-autofocus />
      </Dialog>,
    );
    expect(input).toHaveFocus();
    opener.remove();
  });

  it('lets an open select inside claim Escape before the dialog', async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Settings">
        <Select
          aria-label="Mode"
          value="a"
          onChange={vi.fn()}
          options={[
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ]}
        />
      </Dialog>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Mode' });
    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape that a control prevented only when unclaimed', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Shortcuts">
        <input aria-label="Recorder" onKeyDown={(event) => event.preventDefault()} />
      </Dialog>,
    );
    fireEvent.keyDown(screen.getByLabelText('Recorder'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders nothing when closed', () => {
    render(<Dialog open={false} onClose={vi.fn()} title="Hidden" />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Tabs', () => {
  it('exposes tab semantics and moves selection with arrow keys', () => {
    const onChange = vi.fn();
    render(
      <Tabs
        aria-label="Panels"
        value="a"
        onChange={onChange}
        items={[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ]}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Alpha' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('b');
  });
});

describe('Input', () => {
  it('keeps the same field when trailing content appears while typing', () => {
    function Harness() {
      const [value, setValue] = useState('');
      return (
        <Input
          aria-label="Hex"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          trailing={value ? <span>ok</span> : undefined}
        />
      );
    }
    render(<Harness />);
    const field = screen.getByLabelText('Hex');
    field.focus();
    fireEvent.change(field, { target: { value: '#' } });
    expect(screen.getByText('ok')).toBeInTheDocument();
    expect(screen.getByLabelText('Hex')).toBe(field);
    expect(field).toHaveFocus();
  });
});

describe('Switch and Field', () => {
  it('toggles through its visible label', () => {
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onCheckedChange} label="Broadcast" />);
    fireEvent.click(screen.getByRole('switch', { name: 'Broadcast' }));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('wires the label, helper, and error onto the control', () => {
    render(
      <Field label="Host" helper="Name or address" error="Required">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Host');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Required');
  });
});

describe('toaster', () => {
  it('shows, caps, and dismisses notifications', async () => {
    render(<Toaster />);
    act(() => {
      toaster.create({ title: 'Saved', type: 'success' });
    });
    expect(screen.getByText('Saved')).toBeInTheDocument();

    act(() => {
      for (let index = 0; index < 4; index += 1) toaster.create({ title: `Note ${index}` });
    });
    await waitFor(() => expect(screen.queryByText('Saved')).not.toBeInTheDocument());
    expect(screen.getAllByRole('status')).toHaveLength(3);

    act(() => toaster.dismiss());
    await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
  });
});
