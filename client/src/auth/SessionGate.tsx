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

type SessionLoadState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; session: Session };

type SessionContextValue = {
  session: Session | null;
  setSession: (session: Session | null) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const sessionFromStorage = (): SessionLoadState => {
  const stored = readStoredSession();
  return stored ? { status: "authenticated", session: stored } : { status: "loading" };
};

export const useSession = () => {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Session is not available.");
  return value;
};

export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<SessionLoadState>(sessionFromStorage);
  const writes = useRef(0);

  const setSession = useCallback((next: Session | null) => {
    writes.current += 1;
    if (next) writeStoredSession(next);
    else clearStoredSession();
    setState(next ? { status: "authenticated", session: next } : { status: "anonymous" });
  }, []);

  useEffect(() => {
    const seen = writes.current;
    let cancelled = false;
    void readSession()
      .then((next) => {
        if (cancelled || writes.current !== seen) return;
        if (next) writeStoredSession(next);
        else clearStoredSession();
        setState(next ? { status: "authenticated", session: next } : { status: "anonymous" });
      })
      .catch(() => {
        if (cancelled || writes.current !== seen) return;
        if (readStoredSession()) return;
        setState({ status: "anonymous" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <div className="flex min-h-svh items-center justify-center bg-canvas">
        <Icon className="size-10"><SpinnerIcon /></Icon>
      </div>
    );
  }

  const session = state.status === "authenticated" ? state.session : null;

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
