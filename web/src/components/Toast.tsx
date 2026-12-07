import { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';

type Toast = { msg: string; error?: boolean } | null;
const Ctx = createContext<(msg: string, error?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<Toast>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((msg: string, error?: boolean) => {
    setT({ msg, error });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setT(null), error ? 6000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t && <div role="status" aria-live="polite" className={`toast${t.error ? ' error' : ''}`}>{t.msg}</div>}
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
