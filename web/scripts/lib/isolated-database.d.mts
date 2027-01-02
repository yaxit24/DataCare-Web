export const DEFAULT_ISOLATED_DATABASE_PORT: '55433';
export type IsolatedDatabaseEnvironment = Record<string, string | undefined>;
export function isolatedDatabasePort(env?: IsolatedDatabaseEnvironment): string;
export function isolatedDatabaseProblems(
  env?: IsolatedDatabaseEnvironment,
  options?: { requireDatabaseName?: boolean },
): string[];
export function assertIsolatedTestDatabase(label?: string, env?: IsolatedDatabaseEnvironment): void;
