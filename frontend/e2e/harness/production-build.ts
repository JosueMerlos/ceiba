import { createReadStream, existsSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import { extname, join, normalize } from "node:path";
import { createGzip } from "node:zlib";

// The policy production enforces on /c/*: the same one the dev proxy sends in report-only mode.
export const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
export const DIST = normalize(join(import.meta.dirname, "../../apps/booking/dist"));
const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".html": "text/html",
};
const UPSTREAM = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080");

/** The built page behind the enforced CSP, with /api passed to the dev proxy as if both shared an origin. */
export function serveProductionBuild(): Promise<Server> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    if (url.pathname.startsWith("/api/")) {
      const upstream = httpRequest(
        {
          host: UPSTREAM.hostname,
          port: UPSTREAM.port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: UPSTREAM.host, origin: UPSTREAM.origin },
        },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.pipe(res);
        },
      );
      req.pipe(upstream);
      return;
    }
    const asset = normalize(join(DIST, url.pathname.replace(/^\/c\//, "")));
    const file =
      asset.startsWith(DIST) && extname(asset) && existsSync(asset)
        ? asset
        : join(DIST, "index.html");
    // Compressed like any production front: the page's weight budget is measured in gzip.
    const compress =
      /\bgzip\b/.test(req.headers["accept-encoding"] ?? "") && extname(file) !== ".woff2";
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "content-security-policy": STRICT_CSP,
      ...(compress ? { "content-encoding": "gzip" } : {}),
    });
    const body = createReadStream(file);
    (compress ? body.pipe(createGzip()) : body).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}
