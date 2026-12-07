export function canViewFirstContactQuota(role: string | undefined): boolean {
  return role === "admin" || role === "sales_lead";
}

export async function loadOptionalQuota<T>(load: () => Promise<T>): Promise<T | undefined> {
  try {
    return await load();
  } catch {
    return undefined;
  }
}
