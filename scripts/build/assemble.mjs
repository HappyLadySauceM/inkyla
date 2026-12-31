import { buildEdition } from "./edition.mjs";
import { cp, mkdir, mkdtemp, open, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../../", import.meta.url)));
const version = process.argv[2];
if (!version) throw new Error("Missing version");
const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const arch = process.env.KC_TARGET_ARCH || "amd64";
if (!["amd64", "arm64"].includes(arch)) throw new Error("Invalid Linux target architecture");
const cpu = arch === "amd64" ? "x64" : "arm64";
const seed = "bin/.seed";
await rm(seed, { recursive: true, force: true });
await mkdir(seed + "/api", { recursive: true });
// Previous launchers require the original executable, and archives cannot contain links.
// 旧启动器需要原可执行文件，升级归档不允许包含链接。
const executable = seed + "/api/inkyla";
try {
  await cp("bin/inkyla", executable);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  await cp("bin/knowledge-core", executable);
}
const api = await open(executable, "r");
try {
  const header = Buffer.alloc(20);
  await api.read(header, 0, header.length, 0);
  if (header.readUInt32BE(0) !== 0x7f454c46 || header.readUInt16LE(18) !== (arch === "amd64" ? 62 : 183))
    throw new Error("API binary does not match target architecture");
} finally {
  await api.close();
}
await cp(executable, seed + "/api/knowledge-core");
// CI builds with hoisted dependencies because the updater rejects symlinks.
// CI 使用提升式依赖布局构建，因为升级程序拒绝符号链接。
const standalone = process.argv[3] === "--standalone";
await cp("web/.next/standalone", seed + "/web", {
  recursive: true,
  filter: (path) =>
    !/(^|[\\/])\.env.*$/.test(path) &&
    (standalone || !/(^|[\\/])node_modules$/.test(path)),
});
await cp("web/pnpm-lock.yaml", seed + "/web/pnpm-lock.yaml");
// Cross-builds must install the target musl bindings from the same frozen lockfile.
// 跨平台构建时使用同一份锁文件安装目标架构的 musl 绑定。
function install(dir) {
  execFileSync("pnpm", ["install", "--prod", "--frozen-lockfile", "--config.node-linker=hoisted",
    "--ignore-scripts", "--os=linux", "--cpu=" + cpu, "--libc=musl"],
    { cwd: dir, stdio: "inherit", shell: process.platform === "win32" });
}
if (!standalone) install(seed + "/web");
const img = seed + "/web/node_modules/@img";
const bindings = ["sharp-linuxmusl-" + cpu, "sharp-libvips-linuxmusl-" + cpu];
if (!bindings.every(name => existsSync(join(img, name)))) {
  const dir = await mkdtemp(join(tmpdir(), "inkyla-sharp-"));
  try {
    for (const file of ["package.json", "pnpm-lock.yaml"]) await cp("web/" + file, join(dir, file));
    install(dir);
    for (const name of bindings)
      await cp(join(dir, "node_modules/@img", name), join(img, name), { recursive: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
for (const name of await readdir(img)) {
  if (name.startsWith("sharp-") && !bindings.includes(name))
    await rm(join(img, name), { recursive: true });
}
const metadata = JSON.stringify({ version, commit, ...(arch === "arm64" && { arch }), edition: buildEdition(".", commit) }) + "\n";
await writeFile(seed + "/manifest.json", metadata);
await writeFile(seed + "/web/public/build-info.json", metadata);
execFileSync(
  "go",
  [
    "build",
    "-trimpath",
    "-ldflags=-s -w",
    "-o",
    seed + "/api/migrate",
    "./sql/migrate",
  ],
  {
    env: { ...process.env, GOOS: "linux", GOARCH: arch, CGO_ENABLED: "0" },
    stdio: "inherit",
  },
);
for (const dir of ["migrations", "sqlite"]) {
  await cp("sql/" + dir, seed + "/sql/" + dir, {
    recursive: true,
    filter: (path) => !path.endsWith(".go"),
  });
}
