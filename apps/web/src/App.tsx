import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { RoleGuard } from "./components/RoleGuard";
import { Chat } from "./pages/Chat";
import { Login } from "./pages/Login";
import { Practice } from "./pages/Practice";
import { Register } from "./pages/Register";
import { TeacherOverview } from "./pages/TeacherOverview";
import { TeacherGroupDetail } from "./pages/TeacherGroupDetail";
import { Home } from "./pages/Home";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Home />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chat"
          element={
            <RoleGuard allow={["student"]}>
              <Chat />
            </RoleGuard>
          }
        />
        <Route
          path="/practice"
          element={
            <RoleGuard allow={["student"]}>
              <Practice />
            </RoleGuard>
          }
        />
        <Route
          path="/teacher"
          element={
            <RoleGuard allow={["teacher", "admin"]}>
              <TeacherOverview />
            </RoleGuard>
          }
        />
        <Route
          path="/teacher/groups/:id"
          element={
            <RoleGuard allow={["teacher", "admin"]}>
              <TeacherGroupDetail />
            </RoleGuard>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
