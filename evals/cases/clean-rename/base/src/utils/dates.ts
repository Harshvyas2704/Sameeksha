import type { Task } from "../types";

export function isTaskOverdue(t: Task & { due: string }, n: Date = new Date()): boolean {
  const d = new Date(t.due);
  return !t.done && d.getTime() < n.getTime();
}
