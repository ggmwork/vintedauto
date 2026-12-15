export const VINTED_AUTO_EXTENSION_ORIGIN =
  "chrome-extension://jjlanfbmjhiodmoamflpjclhfcjhcemb";

export function isLocalVintedExtensionRequest(request: Request, options?: { allowOmittedOrigin: boolean }) {
  const loopbackHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
  const origin = request.headers.get("origin");

  return (
    (origin === VINTED_AUTO_EXTENSION_ORIGIN || (origin === null && options?.allowOmittedOrigin === true)) &&
    loopbackHost.test(new URL(request.url).host) &&
    loopbackHost.test(request.headers.get("host") ?? "")
  );
}

const CORS_HEADER_ENTRIES = [
  ["access-control-allow-origin", VINTED_AUTO_EXTENSION_ORIGIN],
  ["access-control-allow-methods", "GET,POST,OPTIONS"],
  ["access-control-allow-headers", "content-type"],
  ["access-control-max-age", "86400"],
  ["vary", "origin"],
] as const;

export function buildVintedExtensionCorsHeaders(headers?: HeadersInit) {
  const nextHeaders = new Headers(headers);

  for (const [key, value] of CORS_HEADER_ENTRIES) {
    nextHeaders.set(key, value);
  }

  return nextHeaders;
}

export function applyVintedExtensionCors<T extends Response>(response: T) {
  for (const [key, value] of CORS_HEADER_ENTRIES) {
    response.headers.set(key, value);
  }

  return response;
}

export function createVintedExtensionCorsOptionsResponse() {
  return new Response(null, {
    status: 204,
    headers: buildVintedExtensionCorsHeaders(),
  });
}
