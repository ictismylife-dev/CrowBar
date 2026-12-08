import {
  BarChart3,
  Cpu,
  Database,
  FolderKanban,
  GitBranch,
  Globe,
  Layers,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { AppIconKey } from '../shared/types.ts';

export const ICON_OPTIONS: { key: AppIconKey; label: string }[] = [
  { key: 'globe', label: 'Web App' },
  { key: 'terminal', label: 'Console' },
  { key: 'database', label: 'Database' },
  { key: 'bar-chart', label: 'Analytics' },
  { key: 'shield', label: 'Security' },
  { key: 'layers', label: 'Platform' },
  { key: 'cpu', label: 'Compute' },
  { key: 'git-branch', label: 'Repos' },
  { key: 'folder', label: 'Workspace' },
  { key: 'wrench', label: 'Utility' },
];

export function AppIcon({
  iconKey,
  className = 'w-5 h-5',
}: {
  iconKey: AppIconKey;
  className?: string;
}) {
  switch (iconKey) {
    case 'terminal':
      return <Terminal className={className} aria-hidden="true" />;
    case 'database':
      return <Database className={className} aria-hidden="true" />;
    case 'bar-chart':
      return <BarChart3 className={className} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'cpu':
      return <Cpu className={className} aria-hidden="true" />;
    case 'git-branch':
      return <GitBranch className={className} aria-hidden="true" />;
    case 'folder':
      return <FolderKanban className={className} aria-hidden="true" />;
    case 'wrench':
      return <Wrench className={className} aria-hidden="true" />;
    case 'globe':
    default:
      return <Globe className={className} aria-hidden="true" />;
  }
}
