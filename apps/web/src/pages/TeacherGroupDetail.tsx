import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { TeacherStudent, TopicDifficulty } from "@eduasist/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function TeacherGroupDetail() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const [students, setStudents] = useState<TeacherStudent[] | null>(null);
  const [difficulties, setDifficulties] = useState<TopicDifficulty[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !id) return;
    Promise.all([api.teacherStudents(id, token), api.teacherDifficulties(id, token)]).then(
      ([s, d]) => {
        setStudents(s.items);
        setDifficulties(d.items);
      },
      () => setError("No se pudo cargar la información del grupo."),
    );
  }, [id, token]);

  if (!id) return null;
  if (error) return <p className="text-sm text-red-600">{error}</p>;

  async function downloadCsv() {
    if (!token || !id) return;
    const res = await fetch(api.teacherExportCsvUrl(id), {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grupo-${id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link to="/teacher" className="text-sm text-brand-700 hover:underline">
            ← Panel docente
          </Link>
          <h1 className="text-xl font-semibold">Grupo</h1>
        </div>
        <button onClick={downloadCsv} className="btn-primary">
          Exportar CSV
        </button>
      </div>

      <StudentsTable students={students} />
      <DifficultiesCard difficulties={difficulties} />
    </section>
  );
}

function StudentsTable({ students }: { students: TeacherStudent[] | null }) {
  if (!students) return <p className="text-sm text-slate-500">Cargando estudiantes…</p>;
  if (students.length === 0) return <p className="text-sm text-slate-500">Sin estudiantes inscritos.</p>;

  return (
    <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2">Estudiante</th>
            <th className="px-4 py-2">Grado</th>
            <th className="px-4 py-2">Chats</th>
            <th className="px-4 py-2">Intentos</th>
            <th className="px-4 py-2">Aciertos</th>
            <th className="px-4 py-2">Última actividad</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => (
            <tr key={s.student_id} className="border-t">
              <td className="px-4 py-2">
                <div className="font-medium">{s.full_name}</div>
                <div className="text-xs text-slate-500">{s.email}</div>
              </td>
              <td className="px-4 py-2">{s.grade ?? "—"}</td>
              <td className="px-4 py-2">{s.chats_count}</td>
              <td className="px-4 py-2">{s.attempts_count}</td>
              <td className="px-4 py-2">
                {s.accuracy === null ? "—" : `${Math.round(s.accuracy * 100)}%`}
              </td>
              <td className="px-4 py-2 text-slate-500">
                {s.last_active_at ? new Date(s.last_active_at).toLocaleString() : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DifficultiesCard({ difficulties }: { difficulties: TopicDifficulty[] | null }) {
  if (!difficulties) return null;

  return (
    <div className="rounded-lg border bg-white p-4 shadow-sm">
      <h2 className="mb-3 font-semibold">Temas con más dudas (últimos 30 días)</h2>
      {difficulties.length === 0 ? (
        <p className="text-sm text-slate-500">
          Aún no hay suficientes interacciones etiquetadas por tema.
        </p>
      ) : (
        <ul className="space-y-2">
          {difficulties.map((t) => (
            <li key={t.topic_id} className="flex items-center gap-3">
              <div className="min-w-[180px] text-sm">
                <div className="font-medium">{t.topic_name}</div>
                <div className="text-xs text-slate-500">{t.subject_name}</div>
              </div>
              <Bar value={t.interactions_30d} max={maxValue(difficulties)} />
              <div className="w-24 text-right text-xs text-slate-500">
                {t.interactions_30d} chats
                {t.accuracy !== null && ` · ${Math.round(t.accuracy * 100)}%`}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function maxValue(arr: TopicDifficulty[]): number {
  return Math.max(1, ...arr.map((t) => t.interactions_30d));
}

function Bar({ value, max }: { value: number; max: number }) {
  const pct = Math.max(2, Math.round((value / max) * 100));
  return (
    <div className="h-2 flex-1 rounded-full bg-slate-100">
      <div className="h-2 rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
    </div>
  );
}
