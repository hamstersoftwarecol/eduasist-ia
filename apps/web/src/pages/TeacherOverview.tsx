import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { TeacherGroupOverview } from "@eduasist/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function TeacherOverview() {
  const { token } = useAuth();
  const [groups, setGroups] = useState<TeacherGroupOverview[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api.teacherOverview(token).then(
      (r) => setGroups(r.items),
      () => setError("No se pudo cargar el panel."),
    );
  }, [token]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!groups) return <p className="text-sm text-slate-500">Cargando…</p>;

  if (groups.length === 0) {
    return (
      <div className="rounded-md bg-yellow-50 p-4 text-sm text-yellow-800">
        Aún no tienes grupos asignados. Pide al administrador que te asigne uno.
      </div>
    );
  }

  return (
    <section>
      <header className="mb-4">
        <h1 className="text-xl font-semibold">Panel docente</h1>
        <p className="text-sm text-slate-500">Resumen de tus grupos y actividad reciente.</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <Link
            key={g.group_id}
            to={`/teacher/groups/${g.group_id}`}
            className="group rounded-lg border bg-white p-4 shadow-sm transition hover:border-brand-500 hover:shadow"
          >
            <div className="mb-1 flex items-center justify-between">
              <h2 className="font-semibold group-hover:text-brand-700">{g.group_name}</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                {g.grade}° · {g.academic_year}
              </span>
            </div>
            <p className="mb-3 text-sm text-slate-500">{g.subject_name ?? "Sin materia"}</p>
            <dl className="flex justify-between text-sm">
              <Stat label="Estudiantes" value={g.student_count} />
              <Stat label="Chats (30d)" value={g.interactions_30d} />
            </dl>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-lg font-semibold text-slate-800">{value}</dd>
    </div>
  );
}
