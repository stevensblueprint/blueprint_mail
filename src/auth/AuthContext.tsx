import { createContext, useContext, type ReactNode } from "react";
import type { Auth } from "./auth";

const AuthContext = createContext<Auth | undefined>(undefined);

export function AuthProvider({ auth, children }: { auth: Auth; children: ReactNode }) {
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("Blueprint Mail: useAuth needs <AuthProvider>");
  return auth;
}
