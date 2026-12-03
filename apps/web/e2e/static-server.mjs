// Serves the static export (apps/web/out) for end-to-end tests, the way Caddy
// serves it in production: /path/ → /path/index.html, unknown paths → 404.html.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../out/", import.meta.url));
const policies = JSON.parse(readFileSync(new URL("../dist/web-csp.json", import.meta.url), "utf8"));
const port = Number(process.env.PORT ?? 3100);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
};

function resolve(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0] ?? "/")).replace(
    /^(\.\.[/\\])+/,
    "",
  );
  let file = join(root, clean);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
  return existsSync(file) ? file : null;
}

createServer((req, res) => {
  const found = resolve(req.url ?? "/");
  const file = found ?? join(root, "404.html");
  const type = extname(file);
  const headers = { "content-type": types[type] ?? "application/octet-stream" };
  if (type === ".html") {
    const path = "/" + relative(root, file).split(sep).join("/");
    const policy = policies[path];
    if (!policy) throw new Error(`Missing generated CSP for ${path}`);
    headers["content-security-policy"] = policy;
  }
  res.writeHead(found ? 200 : 404, headers);
  createReadStream(file).pipe(res);
}).listen(port, () => {
  process.stdout.write(`Serving ${root} on http://localhost:${port}\n`);
});
