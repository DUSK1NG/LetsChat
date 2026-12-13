import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePresence } from './presence';

function Probe({ open, exitMs = 200 }: { open: boolean; exitMs?: number }) {
  const { mounted, phase } = usePresence(open, exitMs);
  if (!mounted) return <span data-testid="probe" data-phase={phase}>gone</span>;
  return <span data-testid="probe" data-phase={phase}>{phase}</span>;
}

describe('usePresence', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('mounts immediately and reports open', () => {
    render(<Probe open />);
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'open');
  });

  it('keeps the element mounted while closing, then unmounts after the exit time', () => {
    const { rerender } = render(<Probe open />);
    rerender(<Probe open={false} />);
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'closing');
    act(() => { vi.advanceTimersByTime(199); });
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'closing');
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'closed');
  });

  it('never mounts when it starts closed', () => {
    render(<Probe open={false} />);
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'closed');
  });

  it('cancels the pending exit when reopened mid-close', () => {
    const { rerender } = render(<Probe open />);
    rerender(<Probe open={false} />);
    rerender(<Probe open />);
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'open');
  });

  it('closes immediately when the exit time is zero (reduced motion)', () => {
    const { rerender } = render(<Probe open exitMs={0} />);
    rerender(<Probe open={false} exitMs={0} />);
    expect(screen.getByTestId('probe')).toHaveAttribute('data-phase', 'closed');
  });
});
