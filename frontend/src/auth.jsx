import { createContext, useCallback, useContext, useEffect, useState } from "react";

const AuthContext = createContext(null);

const readToken = () => { try { return localStorage.getItem("token"); } catch { return null; } };

export function AuthProvider({ children }) {
  const [token, setToken] = useState(readToken);

  const login = useCallback((t) => {
    try { localStorage.setItem("token", t); } catch { /* storage unavailable */ }
    setToken(t);
  }, []);

  const logout = useCallback(() => {
    try { localStorage.removeItem("token"); } catch { /* storage unavailable */ }
    setToken(null);
  }, []);

  // api.js fires this event when the backend says our token is no longer valid
  useEffect(() => {
    window.addEventListener("auth-expired", logout);
    return () => window.removeEventListener("auth-expired", logout);
  }, [logout]);

  return <AuthContext.Provider value={{ token, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
