import { allocat } from './allocat';
import { whyvern } from './whyvern';
import { centipede } from './centipede';
import type { CrowBarApp } from './types';

export const apps: readonly CrowBarApp[] = [allocat, whyvern, centipede];
