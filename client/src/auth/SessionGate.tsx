import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet } from "react-router";

import { readSession, type Session } from "./session";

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
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void readSession().then((next) => {
      if (!cancelled) setSession(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (session === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-canvas text-fg-muted">
        Loading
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
