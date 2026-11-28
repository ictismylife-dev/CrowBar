import type { ComponentType } from 'react';

export type AppWorkspace = {
  id: string;
  name: string;
  role: 'owner' | 'editor' | 'viewer';
};

export type AppProps = {
  workspace: AppWorkspace;
  toolbarSlot: HTMLElement | null;
};

type AppMetadata = {
  id: string;
  name: string;
  description: string;
  icon: string;
};

export type CrowBarApp =
  | (AppMetadata & { status: 'planned' })
  | (AppMetadata & { status: 'available'; component: ComponentType<AppProps> });
