export function isAutomationEnabled(config: { get: (key: string, defaultValue?: string) => string | undefined }): boolean {
  return (config.get('AUTOMATION_ENABLED', 'false') ?? 'false').trim().toLowerCase() === 'true';
}
