import { Link, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import { Logo } from "./components/Icons.jsx";
import Login from "./pages/Login.jsx";
import Documents from "./pages/Documents.jsx";
import Chat from "./pages/Chat.jsx";

export const APP_NAME = "Document Assistant";

function Layout() {
  const { logout } = useAuth();
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand"><Logo /> <span>{APP_NAME}</span></Link>
        <button className="btn ghost" onClick={logout}>Log out</button>
      </header>
      <main className="main"><Outlet /></main>
    </div>
  );
}

export default function App() {
  const { token } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={token ? <Navigate to="/" replace /> : <Login />} />
      <Route element={token ? <Layout /> : <Navigate to="/login" replace />}>
        <Route path="/" element={<Documents />} />
        <Route path="/documents/:id" element={<Chat />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
