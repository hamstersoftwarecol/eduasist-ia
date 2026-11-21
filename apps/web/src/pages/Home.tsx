import { Navigate } from "react-router-dom";
import { useAuth } from "../lib/auth";

export function Home() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === "student") return <Navigate to="/chat" replace />;
  return <Navigate to="/teacher" replace />;
}
