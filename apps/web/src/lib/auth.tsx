import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AuthResponse } from "@eduasist/shared";
import { api } from "./api";

type SessionUser = AuthResponse["user"];

interface AuthContextValue {
  token: string | null;
  user: SessionUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { email: string; password: string; full_name: string; grade: number }) => Promise<void>;
  logout: () => void;
}

const AuthCtx = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = "eduasist.session";

interface Persisted {
  token: string;
  user: SessionUser;
  expires_at: number;
}

function readStored(): Persisted | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Persisted;
    if (!parsed.token || parsed.expires_at * 1000 < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ token: string | null; user: SessionUser | null; ready: boolean }>({
    token: null,
    user: null,
    ready: false,
  });

  useEffect(() => {
    const stored = readStored();
    setState({ token: stored?.token ?? null, user: stored?.user ?? null, ready: true });
  }, []);

  const persist = useCallback((data: AuthResponse) => {
    const toStore: Persisted = { token: data.token, user: data.user, expires_at: data.expires_at };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    setState({ token: data.token, user: data.user, ready: true });
  }, []);

  const login = useCallback(
    async (email: string, password: string) => persist(await api.login({ email, password })),
    [persist],
  );
  const register = useCallback(
    async (data: { email: string; password: string; full_name: string; grade: number }) =>
      persist(await api.register(data)),
    [persist],
  );
  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState({ token: null, user: null, ready: true });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, register, logout }),
    [state, login, register, logout],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}
