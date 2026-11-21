import { useEffect, useState } from "react";
import type { Subject, Topic } from "@eduasist/shared";
import { api } from "./api";

export function useTopicPicker(token: string | null) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subjectId, setSubjectId] = useState<string>("");
  const [topicId, setTopicId] = useState<string>("");

  // Cargar materias
  useEffect(() => {
    if (!token) return;
    api.listSubjects(token).then(
      (r) => setSubjects(r.items),
      () => setSubjects([]),
    );
  }, [token]);

  // Cargar temas cuando cambia la materia seleccionada
  useEffect(() => {
    if (!token || !subjectId) {
      setTopics([]);
      setTopicId("");
      return;
    }
    api.listTopics(subjectId, token).then(
      (r) => {
        setTopics(r.items);
        setTopicId("");
      },
      () => setTopics([]),
    );
  }, [subjectId, token]);

  return { subjects, topics, subjectId, topicId, setSubjectId, setTopicId };
}
