import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import type { UserRole } from "@eduasist/shared";
import { useAuth } from "../lib/auth";

export function RoleGuard({ allow, children }: { allow: UserRole[]; children: ReactNode }) {
  const { user, ready, token } = useAuth();
  if (!ready) return null;
  if (!token) return <Navigate to="/login" replace />;
  if (!user || !allow.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}
