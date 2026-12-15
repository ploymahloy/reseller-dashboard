import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, Outlet } from "react-router";

import {
  clearStoredSession,
  readSession,
  readStoredSession,
  writeStoredSession,
  type Session,
} from "./session";
import { Icon, SpinnerIcon } from "@/components";

type SessionState = {
  session: Session | null;
  setSession: (session: Session | null) => void;
};

const SessionContext = createContext<SessionState | null>(null);

export const useSession = () => {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Session is not available.");
  return value;
};

export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSessionState] = useState<Session | null | undefined>(() => readStoredSession() ?? undefined);
  const writes = useRef(0);

  const setSession = useCallback((next: Session | null) => {
    writes.current += 1;
    if (next) writeStoredSession(next);
    else clearStoredSession();
    setSessionState(next);
  }, []);

  useEffect(() => {
    const seen = writes.current;
    let cancelled = false;
    void readSession()
      .then((next) => {
        if (cancelled || writes.current !== seen) return;
        if (next) writeStoredSession(next);
        else clearStoredSession();
        setSessionState(next);
      })
      .catch(() => {
        if (cancelled || writes.current !== seen) return;
        if (readStoredSession()) return;
        setSessionState(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (session === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-canvas">
        <Icon className="size-10"><SpinnerIcon /></Icon>
      </div>
    );
  }

  return (
    <SessionContext.Provider value={{ session, setSession }}>
      {children}
    </SessionContext.Provider>
  );
};

export const RequireSession = () => {
  const { session } = useSession();
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
};

export const GuestOnly = ({ children }: { children: ReactNode }) => {
  const { session } = useSession();
  if (session) return <Navigate to="/acquisitions" replace />;
  return children;
};
