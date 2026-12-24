import type { ReactNode } from 'react';

export interface PressableProps {
  /** Goes to another screen. */
  readonly href?: string | undefined;
  /** Does something on this screen. */
  readonly onClick?: (() => void) | undefined;
}

/** A link if it goes somewhere, a button if it does something, and plain content otherwise. */
export function Pressable({
  href,
  onClick,
  className,
  children,
}: PressableProps & { readonly className: string; readonly children: ReactNode }) {
  if (href !== undefined)
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  if (onClick)
    return (
      <button type="button" className={className} onClick={onClick}>
        {children}
      </button>
    );
  return <div className={className}>{children}</div>;
}
