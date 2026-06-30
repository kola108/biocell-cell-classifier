interface ApiErrorBody {
  error?: string;
  message?: string;
}

/** Turn any thrown/HTTP error into a short, user-facing message. */
export function toErrorMessage(err: unknown): string {
  const e = err as { status?: number; error?: ApiErrorBody; message?: string };
  if (e?.error?.message) {
    return e.error.message;
  }
  if (e?.error?.error) {
    return e.error.error;
  }
  if (e?.status === 0) {
    return 'Cannot reach the API. Is the server running and is this origin allowed by CORS?';
  }
  if (e?.status) {
    return `Error ${e.status}: ${e.message ?? 'request failed'}`;
  }
  return e?.message ?? 'Unexpected error';
}
