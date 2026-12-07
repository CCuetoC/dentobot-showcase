export interface ReportCursor {
  fechaCreacion: string;
  id: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function encodeBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/u,
    "",
  );
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4;
  return atob(padding ? `${normalized}${"=".repeat(4 - padding)}` : normalized);
}

export function encodeReportCursor(cursor: ReportCursor): string {
  return encodeBase64Url(JSON.stringify(cursor));
}

export function parseReportCursor(value: string | null): ReportCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(decodeBase64Url(value)) as Record<
      string,
      unknown
    >;
    const fechaCreacion = typeof parsed.fechaCreacion === "string"
      ? parsed.fechaCreacion
      : "";
    const id = typeof parsed.id === "string" ? parsed.id : "";
    const timestamp = Date.parse(fechaCreacion);
    if (
      !fechaCreacion || !Number.isFinite(timestamp) || !UUID_PATTERN.test(id)
    ) return null;
    return { fechaCreacion: new Date(timestamp).toISOString(), id };
  } catch {
    return null;
  }
}
