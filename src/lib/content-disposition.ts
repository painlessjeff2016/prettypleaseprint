/**
 * Build a Unicode-safe Content-Disposition header.
 * RFC 6266 / RFC 8187.
 */
export function contentDisposition(filename: string): string {
  const safe = filename.replace(/[\x00-\x1F\x7F]/g, "_");

  const fallback = safe
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E]/g, "_")
    .replace(/["\\/%]/g, "_");

  const encoded = encodeURIComponent(safe)
    .replace(/['()*]/g, (char) =>
      "%" + char.charCodeAt(0).toString(16).toUpperCase()
    );

  return `attachment; filename="${fallback || "model"}"; filename*=UTF-8''${encoded}`;
}
