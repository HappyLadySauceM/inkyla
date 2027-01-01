import { buildEdition, delivery } from "./edition.mjs";
import { stableNotes } from "./release-notes.mjs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { strict as assert } from "node:assert";

const seed = "bin/.seed";
const build = JSON.parse(await readFile(seed + "/manifest.json"));
const { version, commit, edition } = build;
assert.equal(edition, buildEdition(".", commit));
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
assert.match(version, /^v\d+\.\d+\.\d+(-rc\.[1-9]\d*)?$/);
assert.equal(version, process.env.RELEASE_VERSION);
assert.equal(commit, git("rev-parse", "HEAD"));
git("merge-base", "--is-ancestor", commit, "refs/remotes/origin/main");
const {
  BASE_STABLE: base,
  PREVIOUS_RELEASE: previous,
  GITHUB_REPOSITORY: repo,
} = process.env;
assert.equal(repo, "HappyLadySauceM/inkyla");
const first = !base && !previous;
if (first) {
  assert.match(version, /^v3\.0\.0(-rc\.[1-9]\d*)?$/);
  assert.equal(git("tag", "-l", "v*").split("\n").filter(t => /^v(?:[3-9]|[1-9]\d{1,6})(?:\.(?:0|[1-9]\d{0,6})){2}$/.test(t)).length, 0);
} else {
  for (const tag of [base, previous]) {
    assert.match(tag || "", /^v(?:[3-9]|[1-9]\d{1,6})(?:\.(?:0|[1-9]\d{0,6})){2}(-rc\.[1-9]\d*)?$/);
    git("merge-base", "--is-ancestor", tag, commit);
  }
}
const url = "https://github.com/" + repo;
const range = first ? "HEAD" : previous + "..HEAD";
const compare = first ? "" : `[完整变更 · ${previous} → ${version}](${url}/compare/${previous}...${version})`;

function changes() {
  return git("log", "-50", "--format=%h %s", range)
    .split("\n")
    .map((line) => {
      const [sha, ...words] = line.split(" ");
      const subject = words.join(" ").replace(/\(#(\d+)\)$/, "([#$1](" + url + "/pull/$1))");
      return `- [\`${sha}\`](${url}/commit/${sha}) ${subject}`;
    })
    .join("\n")
    .slice(0, 6000);
}

async function releaseNotes() {
  if (version.includes("-rc.")) {
    return `> **候选版，仅供测试。** 请使用独立环境和数据副本。正式版用户不会收到此次更新。

- **版本** \`${version}\`
- **来源** main @ [\`${commit}\`](${url}/commit/${commit})
${first ? "### 首个发行基线" : `- **基准正式版** [${base}](${url}/releases/tag/${base})
- **上次发布** [${previous}](${url}/releases/tag/${previous})

### 自 ${previous} 以来的变更`}

${changes()}`;
  }
  return stableNotes(version);
}
const notes = (await releaseNotes()) + "\n\n" + compare;
const inventory = {
  sqlite: await migrations("sqlite"),
  postgres: await migrations("migrations"),
};
const { FREE_BUILD_MANIFEST: freePath } = process.env;
const channel = delivery(build, inventory, freePath ? JSON.parse(await readFile(freePath)) : undefined);
const { archive } = channel;
await mkdir("dist", { recursive: true });
const path = "dist/" + archive;
execFileSync("tar", [
  "--hard-dereference",
  "--exclude=*/node_modules/.bin",
  "-czf",
  path,
  "-C",
  seed,
  "api",
  "web",
  "sql",
  "manifest.json",
]);
const hash = createHash("sha256");
for await (const chunk of createReadStream(path)) hash.update(chunk);
const size = (await stat(path)).size;
assert.ok(size > 0 && size < 2 ** 31);
async function migrations(dir) {
  const files = (await readdir(seed + "/sql/" + dir, { recursive: true }))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  assert.ok(files.length);
  return Promise.all(
    files.map(async (name) => ({
      name,
      sha256: createHash("sha256")
        .update(await readFile(seed + "/sql/" + dir + "/" + name))
        .digest("hex"),
    })),
  );
}
const manifest = {
  source_branch: "main",
  version,
  commit,
  notes,
  published_at: new Date().toISOString(),
  runtime: "node24-musl",
  ...channel,
  size,
  sha256: hash.digest("hex"),
  migrations: inventory,
};
const raw = JSON.stringify(manifest, null, 2) + "\n";
assert.ok(Buffer.byteLength(raw) <= 65536);
await writeFile(build.arch === "arm64" ? "dist/manifest-arm64.json" : "dist/manifest.json", raw);
