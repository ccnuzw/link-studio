import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = join(root, "out", "provider-runtime");
mkdirSync(target, { recursive: true });
for (const binary of ["runner", "runner.exe"]) {
  const path = join(target, binary);
  if (existsSync(path)) rmSync(path);
}
const goos = process.env.LINK_STUDIO_PROVIDER_GOOS || process.platform;
const goarch = process.env.LINK_STUDIO_PROVIDER_GOARCH || process.arch;
const normalizedGoos = goos === "win32" ? "windows" : goos;
const normalizedGoarch = goarch === "x64" ? "amd64" : goarch;
execFileSync(
  "go",
  [
    "build",
    "-trimpath",
    "-o",
    join(target, normalizedGoos === "windows" ? "runner.exe" : "runner"),
    ".",
  ],
  {
    cwd: join(root, "packages/provider-runtime/runner"),
    env: {
      ...process.env,
      CGO_ENABLED: "0",
      GOOS: normalizedGoos,
      GOARCH: normalizedGoarch,
    },
    stdio: "inherit",
  },
);
