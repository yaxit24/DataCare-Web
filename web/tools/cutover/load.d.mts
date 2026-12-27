import type { PrismaClient } from '@datacare/db';

interface Target {
  owner: PrismaClient;
  app: PrismaClient;
  tenant: string;
}
export function loadTrial(
  options: Target & { from: string; acceptRounding?: boolean },
): Promise<{ tenant: string; tables: number; rows: number; loaded: Record<string, number> }>;
export function openTrial(options: {
  app: PrismaClient;
  tenant: string;
  co: string;
  login: string;
  passwordFile: string;
  openCompany: (
    prisma: PrismaClient,
    scope: { tenantId: string; coCode: string },
    input: { loginName: string; password: string },
  ) => Promise<{ logins: number } | null>;
}): Promise<{ tenant: string; logins: number }>;
export function clearTrial(
  options: Target,
): Promise<{ tenant: string; tables: number; rows: number }>;
