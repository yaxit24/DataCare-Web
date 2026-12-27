import type { PrismaClient } from '@datacare/db';

interface Totals {
  desktop: number;
  web: number;
  different: number;
  notShown?: number;
}
export function compareScreens(options: {
  app: PrismaClient;
  tenant: string;
  figures: string;
  api: Record<string, unknown>;
  today: string;
}): Promise<{
  report: { equal: boolean; years: number; screens: Record<string, Totals> };
  local: Record<
    string,
    Record<string, { key: string; desktop: string[] | null; web: string[] | null }[]>
  >;
}>;
