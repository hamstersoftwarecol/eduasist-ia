import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="font-semibold text-brand-700">
            EduAsist IA
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            {user ? (
              <>
                {user.role === "student" && (
                  <>
                    <NavTab to="/chat">Chat</NavTab>
                    <NavTab to="/practice">Practicar</NavTab>
                  </>
                )}
                {(user.role === "teacher" || user.role === "admin") && (
                  <NavTab to="/teacher">Panel</NavTab>
                )}
                <span className="text-slate-600">
                  {user.full_name} <span className="text-slate-400">· {user.role}</span>
                </span>
                <button
                  onClick={logout}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-100"
                >
                  Salir
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="hover:text-brand-700">
                  Ingresar
                </Link>
                <Link
                  to="/register"
                  className="rounded-md bg-brand-600 px-3 py-1 text-white hover:bg-brand-700"
                >
                  Crear cuenta
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}

function NavTab({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `rounded-md px-2 py-1 ${isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:text-brand-700"}`
      }
    >
      {children}
    </NavLink>
  );
}
