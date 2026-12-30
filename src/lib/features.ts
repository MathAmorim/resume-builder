export function isAiTailoringEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.ENABLE_AI_TAILORING === 'true';
}
