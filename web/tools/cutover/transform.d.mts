export function openExtract(directory: string): unknown;
export function prepare(
  extract: unknown,
  knowledge: unknown,
  options?: { acceptRounding?: boolean },
): { report: { ready: boolean; stops: string[] } };
