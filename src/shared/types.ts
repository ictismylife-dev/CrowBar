export const APP_ICON_KEYS = [
  'globe',
  'terminal',
  'database',
  'bar-chart',
  'shield',
  'layers',
  'cpu',
  'git-branch',
  'folder',
  'wrench',
] as const;

export type AppIconKey = (typeof APP_ICON_KEYS)[number];

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

export interface LauncherApp {
  id: string;
  userId: string;
  name: string;
  url: string;
  category: string;
  description: string;
  iconKey: AppIconKey;
  launchCount: number;
  lastLaunchedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppInputPayload {
  name: string;
  url: string;
  category: string;
  description: string;
  iconKey: AppIconKey;
}
