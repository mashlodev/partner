import { useCallback, useState } from 'react';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Copies text and says how it went, so the message can be read out. */
export function useCopy() {
  const [said, setSaid] = useState('');
  const copyText = useCallback(async (text: string, what: string) => {
    setSaid('');
    const done = await copy(text);
    setSaid(
      done ? `${what} copied` : `Couldn’t copy. Press and hold the ${what.toLowerCase()} instead`,
    );
  }, []);
  /** Opens the phone's share menu, or copies when it doesn't have one. */
  const shareText = useCallback(
    async (text: string, what: string) => {
      if (typeof navigator.share !== 'function') return copyText(text, what);
      try {
        await navigator.share({ text });
      } catch (error) {
        // Closing the share menu is not a problem to report.
        if (!(error instanceof DOMException && error.name === 'AbortError'))
          await copyText(text, what);
      }
    },
    [copyText],
  );
  return { said, copyText, shareText };
}
