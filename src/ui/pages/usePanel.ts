import { useLocation, useNavigate } from 'react-router';

/** Opens and closes panels that have their own address, so a refresh or the back button works. */
export function usePanel(base: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  const isOpen = pathname !== base;
  // Set when the panel was opened from this screen, so closing it goes back a step.
  const canGoBack =
    (location.state as { readonly fromScreen?: boolean } | null)?.fromScreen === true;
  return {
    open: (hash: string) => {
      const fromScreen = !isOpen || canGoBack;
      void navigate(hash.replace('#', ''), { replace: isOpen, state: { fromScreen } });
    },
    close: () => {
      if (canGoBack) void navigate(-1);
      else if (isOpen) void navigate(base, { replace: true });
    },
  };
}
