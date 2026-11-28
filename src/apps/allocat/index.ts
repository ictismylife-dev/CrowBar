import type { CrowBarApp } from '../types';
import { AlloCat } from './AlloCat';

export const allocat: CrowBarApp = {
  id: 'allocat',
  name: 'AlloCat',
  description: 'Monthly project allocations for workspace people. More planning tools are coming.',
  icon: 'A',
  status: 'available',
  component: AlloCat
};
