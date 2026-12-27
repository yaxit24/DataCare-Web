import type { PrismaClient } from '@datacare/db';

interface Totals {
  desktop: number;
  web: number;
  different: number;
}
export function compareTrial(options: {
  owner: PrismaClient;
  app: PrismaClient;
  tenant: string;
  from: string;
  figures: string;
  acceptRounding?: boolean;
}): Promise<{
  report: {
    equal: boolean;
    tables: number;
    rows: number;
    differences: Record<string, { missing: number; extra: number }>;
    figures: Record<string, Totals>;
    vouchers: Record<string, Totals>;
  };
  local: {
    rows: Record<string, { missing: string[][]; extra: string[][] }>;
    figures: Record<string, { key: string[]; desktop: string[] | null; web: string[] | null }[]>;
    vouchers: Record<string, unknown[]>;
  };
}>;
