import { useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Logo } from "../components/Icons.jsx";

export default function Login() {
  const { login } = useAuth();
  const [mode, setMode] = useState("login"); // "login" or "register"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await api(mode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body: { email, password } });
      login(res.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const isLogin = mode === "login";
  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-brand"><Logo /> <span>Document Assistant</span></div>
        <h1>{isLogin ? "Welcome back" : "Create your account"}</h1>
        <p className="muted">Upload a PDF and ask questions. Every answer points to the pages it came from.</p>

        <form onSubmit={submit} className="stack">
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <label className="field">
            <span>Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                   autoComplete={isLogin ? "current-password" : "new-password"} minLength={8} required />
            {!isLogin && <small className="muted">At least 8 characters.</small>}
          </label>
          {error && <div className="alert error" role="alert">{error}</div>}
          <button className="btn primary wide" disabled={busy}>{busy ? "Please wait..." : isLogin ? "Log in" : "Create account"}</button>
        </form>

        <p className="switch">
          {isLogin ? "New here?" : "Already have an account?"}{" "}
          <button className="link" onClick={() => { setMode(isLogin ? "register" : "login"); setError(""); }}>
            {isLogin ? "Create an account" : "Log in"}
          </button>
        </p>
      </div>
    </div>
  );
}
