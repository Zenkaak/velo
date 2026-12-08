const HTML_ERROR_RE = /unexpected token\s*['"]?<|<!doctype|<html\b|is not valid json/i;

export type ParsedApiResponse = {
  data: Record<string, unknown> | null;
  isHtml: boolean;
};

/**
 * Safely parses a fetch Response as JSON without throwing raw SyntaxErrors
 * when an upstream proxy, gateway, or error boundary responds with HTML.
 */
export async function parseApiJson(response: Response): Promise<ParsedApiResponse> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  let text = '';
  try {
    text = await response.text();
  } catch {
    return { data: null, isHtml: false };
  }

  const trimmed = text.trim();
  const looksHtml =
    contentType.includes('text/html') ||
    /^<!doctype\b/i.test(trimmed) ||
    /^<html\b/i.test(trimmed) ||
    trimmed.startsWith('<');

  if (!trimmed || looksHtml) {
    return { data: null, isHtml: looksHtml };
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { data: parsed as Record<string, unknown>, isHtml: false };
    }
    return { data: null, isHtml: false };
  } catch {
    return { data: null, isHtml: false };
  }
}

export function getApiStringField(
  data: Record<string, unknown> | null,
  key: string
): string {
  const value = data?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function sanitizeAuthErrorMessage(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message.trim()
      : err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string'
        ? String((err as { message?: unknown }).message).trim()
        : '';

  if (!raw || HTML_ERROR_RE.test(raw)) {
    return fallback;
  }
  return raw;
}
