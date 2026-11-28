import type { ComponentType } from 'react';

export type AppWorkspace = {
  id: string;
  name: string;
  role: 'owner' | 'editor' | 'viewer';
};

type AppMetadata = {
  id: string;
  name: string;
  description: string;
  icon: string;
};

export type CrowBarApp =
  | (AppMetadata & { status: 'planned' })
  | (AppMetadata & { status: 'available'; component: ComponentType<{ workspace: AppWorkspace }> });
