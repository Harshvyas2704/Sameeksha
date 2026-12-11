const store = new Map<string, unknown>();

export const cache = {
  set: (key: string, value: unknown) => store.set(key, value),
};
