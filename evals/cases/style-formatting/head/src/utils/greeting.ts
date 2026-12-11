export function greeting(name: string, hour: number): string {
  if (hour < 12) {
    return "Good morning, " + name;
  }
  if (hour < 18) {
    return "Good afternoon, " + name;
  }
  return "Good evening, " + name;
}
