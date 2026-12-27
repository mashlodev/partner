import { useEffect, useRef, useState } from 'react';
import type { CoreError, EventBody, Partner } from '../../core/types';
import { type Sender, useServices } from '../../shell/services';
import { withChanges } from '../selectors/setup';

/** Whichever is newer: every change adds to the log. */
const newer = (a: Partner, b: Partner | null) => (b && b.log.length > a.log.length ? b : a);

/**
 * Changes to the draw order. Each is tried out here first, so rows move at once and one that isn't
 * allowed never leaves the page.
 */
export function useDrawOrder(saved: Partner, sender: Sender, savesItself: boolean) {
  const { clock } = useServices();
  const [changes, setChanges] = useState<readonly EventBody[]>([]);
  const [answered, setAnswered] = useState<Partner | null>(null);
  const [refused, setRefused] = useState<CoreError | null>(null);
  const [said, setSaid] = useState('');
  const isSaving = useRef(false);
  const { send, busy, clearError } = sender;
  const base = newer(saved, answered);
  const preview = withChanges(base, changes, clock.now());

  function attempt(change: EventBody, message = ''): boolean {
    const next = [...changes, change];
    const result = withChanges(base, next, clock.now());
    setSaid(message);
    clearError();
    if ('error' in result) {
      setRefused(result.error);
      return false;
    }
    setRefused(null);
    setChanges(next);
    return true;
  }
  /** Sends every change in order. Stops at the first that doesn't get through. */
  async function save(): Promise<boolean> {
    for (const change of changes) {
      const sent = await send(change);
      if (!sent) return false;
      setAnswered(sent.board.partner);
      setChanges((left) => left.slice(1));
    }
    return true;
  }

  useEffect(() => {
    if (!savesItself || changes.length === 0 || busy || isSaving.current) return;
    isSaving.current = true;
    void save().then((isSaved) => {
      isSaving.current = false;
      // Show what is really saved, next to the reason.
      if (!isSaved) setChanges([]);
    });
  });

  return {
    partner: 'error' in preview ? base : preview.partner,
    hasChanges: changes.length > 0,
    refused,
    said,
    attempt,
    save,
    reset: () => {
      setChanges([]);
      setRefused(null);
      setSaid('Put back as it was');
    },
  };
}

export type DrawOrder = ReturnType<typeof useDrawOrder>;
