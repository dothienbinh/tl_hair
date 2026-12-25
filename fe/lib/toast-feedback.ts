export type ToastNotice = { id: number; message: string; kind: "success" | "error" };
export type MutationToastOptions<T> = {
  success?: string | ((value: T) => string);
  background?: boolean;
};

export const GENERIC_ERROR_MESSAGE = "Không thực hiện được. Vui lòng thử lại.";
export function notifyToast(message: string, kind: ToastNotice["kind"] = "success") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("tlhair:toast", { detail: { message, kind } }));
}

export function backendErrorMessage(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { status?: unknown; message?: unknown; response?: { status?: unknown; data?: { message?: unknown } } };
  const status = typeof candidate.status === "number" ? candidate.status : candidate.response?.status;
  if (typeof status !== "number") return null;
  if (status === 401) return null;
  if (typeof status === "number" && status >= 500) return GENERIC_ERROR_MESSAGE;
  const message = typeof candidate.message === "string" ? candidate.message : candidate.response?.data?.message;
  if (typeof message !== "string") return null;
  const normalized = message.trim();
  if (!normalized || /^api error\s*\d+$/i.test(normalized) || /^request failed/i.test(normalized)) return null;
  return normalized;
}

export async function runMutation<T>(
  mutation: () => Promise<T>,
  options: MutationToastOptions<T>,
  notify: (notice: Omit<ToastNotice, "id">) => void,
): Promise<T> {
  try {
    const value = await mutation();
    if (!options.background && options.success) {
      notify({ kind: "success", message: typeof options.success === "function" ? options.success(value) : options.success });
    }
    return value;
  } catch (error) {
    const status = typeof error === "object" && error !== null && "status" in error ? (error as { status?: unknown }).status : undefined;
    if (!options.background && status !== 401) {
      notify({ kind: "error", message: backendErrorMessage(error) ?? GENERIC_ERROR_MESSAGE });
    }
    throw error;
  }
}

export function runGlobalMutation<T>(mutation: () => Promise<T>, options: MutationToastOptions<T>) {
  return runMutation(mutation, options, ({ message, kind }) => notifyToast(message, kind));
}
