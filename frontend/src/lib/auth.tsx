import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, clearToken, getToken, setToken } from "./api.ts";
import type { AuthUser } from "./types.ts";

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  signup: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Decode the JWT payload (no verification — display only) to recover the user
// across reloads without an extra request.
function decodeUser(token: string): AuthUser | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;
    return { id: payload.sub, username: payload.username };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken());
  const [user, setUser] = useState<AuthUser | null>(() => {
    const t = getToken();
    return t ? decodeUser(t) : null;
  });

  useEffect(() => {
    // Drop an expired token on mount.
    if (token && !decodeUser(token)) {
      clearToken();
      setTokenState(null);
      setUser(null);
    }
  }, [token]);

  async function authenticate(
    fn: typeof api.login,
    username: string,
    password: string,
  ) {
    const res = await fn(username, password);
    setToken(res.token);
    setTokenState(res.token);
    setUser(res.user);
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      login: (u, p) => authenticate(api.login, u, p),
      signup: (u, p) => authenticate(api.signup, u, p),
      logout: () => {
        clearToken();
        setTokenState(null);
        setUser(null);
      },
    }),
    [user, token],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
