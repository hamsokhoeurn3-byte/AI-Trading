"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Circle, Clock3, RefreshCw } from "lucide-react";
import PageHeader from "@/components/PageHeader";

type Lesson = {
  id: number;
  title: string;
  content: string | null;
  lessonOrder: number;
  durationMinutes: number;
  completed: boolean;
};

type Course = {
  id: number;
  title: string;
  description: string | null;
  category: string;
  level: string;
  thumbnail: string | null;
  lessons: Lesson[];
};

type ApiError = { error?: string };

export default function AcademyPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progressError, setProgressError] = useState("");
  const [updatingLessons, setUpdatingLessons] = useState<Set<number>>(new Set());

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/academy", { cache: "no-store" });
      const data = (await response.json()) as { courses?: Course[] } & ApiError;
      if (!response.ok) {
        throw new Error(data.error || "Could not load Academy courses.");
      }
      setCourses(Array.isArray(data.courses) ? data.courses : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load Academy courses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  async function toggleLesson(lesson: Lesson) {
    setProgressError("");
    setUpdatingLessons((current) => new Set(current).add(lesson.id));

    try {
      const response = await fetch("/api/academy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId: lesson.id, completed: !lesson.completed }),
      });
      const data = (await response.json()) as {
        progress?: { lessonId: number; completed: boolean };
      } & ApiError;
      if (!response.ok || !data.progress) {
        throw new Error(data.error || "Could not update lesson progress.");
      }

      setCourses((current) =>
        current.map((course) => ({
          ...course,
          lessons: course.lessons.map((item) =>
            item.id === data.progress!.lessonId
              ? { ...item, completed: data.progress!.completed }
              : item,
          ),
        })),
      );
    } catch (updateError) {
      setProgressError(
        updateError instanceof Error ? updateError.message : "Could not update lesson progress.",
      );
    } finally {
      setUpdatingLessons((current) => {
        const next = new Set(current);
        next.delete(lesson.id);
        return next;
      });
    }
  }

  const lessonCount = courses.reduce((total, course) => total + course.lessons.length, 0);
  const completedCount = courses.reduce(
    (total, course) => total + course.lessons.filter((lesson) => lesson.completed).length,
    0,
  );

  return (
    <>
      <PageHeader title="Academy" subtitle="Build trading knowledge step by step." />
      <div className="content-grid">
        <section className="panel wide-panel" aria-labelledby="academy-courses-title">
          <div className="panel-heading">
            <div>
              <h2 id="academy-courses-title">Published courses</h2>
              <p>Explore course lessons and track your learning progress.</p>
            </div>
            <span className="soft-tag">ACADEMY</span>
          </div>

          {loading && (
            <p className="muted-text" role="status">Loading published courses…</p>
          )}

          {!loading && error && (
            <div role="alert">
              <p className="muted-text">{error}</p>
              <button type="button" className="primary-button" onClick={() => void loadCourses()}>
                Try again
              </button>
            </div>
          )}

          {!loading && !error && courses.length === 0 && (
            <p className="muted-text">There are no published courses yet. Check back later.</p>
          )}

          {!loading && !error && courses.length > 0 && (
            <div className="feature-grid">
              {courses.map((course) => (
                <article className="feature-card" key={course.id}>
                  <div className="feature-number">{course.lessons.length}</div>
                  <h3>{course.title}</h3>
                  <p>{course.description || "No course description provided."}</p>
                  <p className="muted-text">
                    {course.category} · {course.level}
                  </p>

                  {course.lessons.length === 0 ? (
                    <p className="muted-text">No lessons are available in this course yet.</p>
                  ) : (
                    <div aria-label={`${course.title} lessons`}>
                      {course.lessons.map((lesson) => {
                        const updating = updatingLessons.has(lesson.id);
                        return (
                          <div key={lesson.id}>
                            <button
                              type="button"
                              className="quick-item"
                              aria-pressed={lesson.completed}
                              disabled={updating}
                              onClick={() => void toggleLesson(lesson)}
                              style={{
                                width: "100%",
                                border: 0,
                                background: "transparent",
                                color: "inherit",
                                textAlign: "left",
                                cursor: updating ? "wait" : "pointer",
                                opacity: updating ? 0.65 : 1,
                              }}
                            >
                              {lesson.completed ? <Check size={17} /> : <Circle size={17} />}
                              <span style={{ flex: 1 }}>{lesson.title}</span>
                              {lesson.durationMinutes > 0 && (
                                <small>
                                  <Clock3 size={13} aria-hidden="true" />{" "}
                                  {lesson.durationMinutes} min
                                </small>
                              )}
                            </button>
                            {lesson.content && (
                              <details style={{ margin: "0 0 10px 28px" }}>
                                <summary className="muted-text" style={{ cursor: "pointer" }}>
                                  Lesson content
                                </summary>
                                <p className="muted-text" style={{ whiteSpace: "pre-line" }}>
                                  {lesson.content}
                                </p>
                              </details>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="panel side-panel">
          <h3>Your learning progress</h3>
          {loading ? (
            <p className="muted-text">Loading your progress…</p>
          ) : error ? (
            <p className="muted-text">Progress is unavailable until courses load.</p>
          ) : lessonCount === 0 ? (
            <p className="muted-text">Progress will appear when published lessons are available.</p>
          ) : (
            <>
              <p className="muted-text">
                {completedCount} of {lessonCount} lessons completed
              </p>
              <div
                role="progressbar"
                aria-label="Lesson completion"
                aria-valuemin={0}
                aria-valuemax={lessonCount}
                aria-valuenow={completedCount}
                style={{
                  height: 8,
                  borderRadius: 8,
                  background: "var(--line)",
                  overflow: "hidden",
                  marginTop: 12,
                }}
              >
                <div
                  style={{
                    width: `${(completedCount / lessonCount) * 100}%`,
                    height: "100%",
                    background: "var(--green)",
                  }}
                />
              </div>
            </>
          )}
          {progressError && (
            <p className="muted-text" role="alert">{progressError}</p>
          )}
          {!loading && error && (
            <button
              type="button"
              className="primary-button"
              onClick={() => void loadCourses()}
              style={{ marginTop: 12 }}
            >
              <RefreshCw size={14} aria-hidden="true" /> Retry
            </button>
          )}
        </aside>
      </div>
    </>
  );
}
