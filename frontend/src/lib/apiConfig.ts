export interface ResolvedApiConfig {
  enabled: boolean;
  baseUrl: string;
}

/**
 * Resolves backend API connectivity from VITE_API_URL and build mode.
 * Use "/" or "same-origin" for same-origin Vercel Services routing (/api/...),
 * an explicit origin (e.g. "https://api.example.com") for standalone backends,
 * or leave unset in production to disable all backend requests.
 */
export function resolveApiConfig(rawEnvUrl: string | undefined, isDev: boolean): ResolvedApiConfig {
  const trimmed = (rawEnvUrl ?? "").trim();

  if (!trimmed) {
    return {
      enabled: isDev,
      baseUrl: "",
    };
  }

  if (trimmed === "/" || trimmed.toLowerCase() === "same-origin") {
    return {
      enabled: true,
      baseUrl: "",
    };
  }

  return {
    enabled: true,
    baseUrl: trimmed.replace(/\/+$/, ""),
  };
}

/** Joins an optional base URL and an API route without producing protocol-relative "//" URLs. */
export function buildApiUrl(baseUrl: string, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return normalizedBase ? `${normalizedBase}${normalizedPath}` : normalizedPath;
}
