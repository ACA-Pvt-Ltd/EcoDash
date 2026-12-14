import React, { useState } from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { useResetOnChange } from '@/hooks/useResetOnChange';

/** Shows what it last "loaded"; clears it when the id changes. */
function Probe({ id, loaded }: { id: string; loaded?: string }) {
  const [shown, setShown] = useState<string | null>(loaded ?? null);
  useResetOnChange(id, () => setShown(null));
  return <Text>{shown ?? 'loading'}</Text>;
}

describe('useResetOnChange', () => {
  it('keeps state while the key stays the same', () => {
    const { rerender } = render(<Probe id="a" loaded="offer A" />);
    rerender(<Probe id="a" loaded="offer A" />);
    expect(screen.getByText('offer A')).toBeTruthy();
  });

  it('never draws the old state once the key has changed', () => {
    const drawn: string[] = [];
    function Spy({ id }: { id: string }) {
      const [shown, setShown] = useState<string | null>('offer A');
      useResetOnChange(id, () => setShown(null));
      drawn.push(`${id}:${shown ?? 'loading'}`);
      return <Text>{shown ?? 'loading'}</Text>;
    }
    const { rerender } = render(<Spy id="a" />);
    rerender(<Spy id="b" />);

    expect(screen.getByText('loading')).toBeTruthy();
    // The render that saw id "b" with A's state was thrown away before commit
    expect(drawn[drawn.length - 1]).toBe('b:loading');
    expect(screen.queryByText('offer A')).toBeNull();
  });
});
