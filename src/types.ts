// Shared shapes used across modules (RULES A6).

export const LAYERS = ["SECURITY", "API", "UI", "NAVIGATION", "GENERAL"] as const;
export type Layer = (typeof LAYERS)[number];

export const DATA_POLICIES = ["internal", "client"] as const;
export type DataPolicy = (typeof DATA_POLICIES)[number];
