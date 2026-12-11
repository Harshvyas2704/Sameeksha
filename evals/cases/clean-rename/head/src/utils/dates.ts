import type { Task } from "../types";

export function isTaskOverdue(task: Task & { due: string }, now: Date = new Date()): boolean {
  const dueDate = new Date(task.due);
  return !task.done && dueDate.getTime() < now.getTime();
}
