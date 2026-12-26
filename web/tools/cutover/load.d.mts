import type { PrismaClient } from '@datacare/db';

interface Target {
  owner: PrismaClient;
  app: PrismaClient;
  tenant: string;
}
export function loadTrial(
  options: Target & { from: string; acceptRounding?: boolean },
): Promise<{ tenant: string; tables: number; rows: number; loaded: Record<string, number> }>;
export function clearTrial(
  options: Target,
): Promise<{ tenant: string; tables: number; rows: number }>;
