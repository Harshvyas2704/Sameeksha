export function isOverdue(due: string, now: Date = new Date()): boolean {
  return new Date(due).getTime() < now.getTime();
}
