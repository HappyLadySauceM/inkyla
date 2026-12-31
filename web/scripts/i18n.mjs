import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createTranslator } from "next-intl";
import ts from "typescript";
import assert from "node:assert/strict";

const [
  command = "check",
  root = existsSync("src/lib/i18n") ? "src/lib/i18n" : "src/i18n",
  packet,
] = process.argv.slice(2);
assert(
  ["check", "export", "import"].includes(command),
  "check | export | import",
);
const codes = [
  "zh-CN",
  "zh-TW",
  "en",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "pt",
  "ru",
];
const source = codes[0];
const dir = join(root, "messages");
const manifest = join(root, "i18n.lock.json");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const encode = (data) => JSON.stringify(data, null, 2) + "\n";
const hash = (value) =>
  createHash("sha256").update(value).digest("hex").slice(0, 32);
const old = existsSync(manifest) ? read(manifest) : {};
const next = Object.create(null);
const changes = [];
const files = new Map();
const modules = readdirSync(join(dir, source)).sort();
assert(modules.length > 0);
assert.deepEqual(readdirSync(dir).sort(), [...codes].sort());
for (const code of codes) {
  const space = join(dir, code);
  const names = modules.filter(
    (name) => name !== "operations.json" || [source, "en"].includes(code),
  );
  const found = readdirSync(space).sort();
  assert.deepEqual(
    found.filter((name) => !names.includes(name)),
    [],
    code + " unexpected file",
  );
  if (command === "check" || code === source)
    assert.deepEqual(found, names, code + " modules");
  for (const name of names) {
    const file = join(space, name);
    const raw = existsSync(file) ? readFileSync(file, "utf8") : "{}";
    const messages = JSON.parse(raw);
    const obj = ts.parseJsonText(file, raw).statements[0]?.expression;
    assert(
      obj &&
        ts.isObjectLiteralExpression(obj) &&
        obj.properties.length === Object.keys(messages).length,
      file + " duplicate key or invalid object",
    );
    assert(
      Object.values(messages).every((v) => typeof v === "string"),
      file + " must contain strings",
    );
    files.set(file, { messages, raw, code });
  }
}
for (const name of modules) {
  assert(/^[\w-]+\.json$/.test(name), name);
  const base = files.get(join(dir, source, name)).messages;
  next[name] = Object.create(null);
  for (const key of Object.keys(base)) {
    assert(!["__proto__", "prototype", "constructor"].includes(key), key);
    next[name][key] = hash(base[key]);
  }
  for (const code of codes.slice(1)) {
    const file = join(dir, code, name);
    const row = files.get(file);
    if (!row) continue;
    for (const key of new Set([
      ...Object.keys(base),
      ...Object.keys(row.messages),
    ])) {
      const value = Object.hasOwn(base, key) ? base[key] : null;
      const before = Object.hasOwn(row.messages, key)
        ? row.messages[key]
        : null;
      if (
        value !== null &&
        before !== null &&
        before.trim() &&
        old[name]?.[key] === next[name][key]
      )
        continue;
      changes.push({
        name,
        key,
        code,
        source: value,
        before,
        translation: value === null ? null : before,
        reviewed: false,
      });
    }
  }
}
if (command === "export") {
  assert(packet, "Specify a new JSON file");
  writeFileSync(packet, encode(changes), { flag: "wx" });
  console.log(changes.length + " entries to review");
  process.exit(0);
}
if (command === "check") {
  if (changes.length)
    throw Error(
      changes.length +
        " translations pending review: " +
        changes
          .slice(0, 5)
          .map((x) => [x.name, x.key, x.code].join("/"))
          .join(", "),
    );
  assert.equal(
    encode(old),
    encode(next),
    "Source index changed. Export and review the changes.",
  );
} else {
  const received = read(packet);
  assert(
    Array.isArray(received) && received.length === changes.length,
    "Incomplete or stale translation batch",
  );
  for (const [i, change] of changes.entries()) {
    const { translation, reviewed, ...identity } = received[i];
    const { name, key, source, code, before } = change;
    assert.deepEqual(
      identity,
      { name, key, source, code, before },
      "Source or existing translation changed. Export again.",
    );
    assert(
      reviewed === true,
      "Review required for " + [name, key, code].join("/"),
    );
    const row = files.get(join(dir, code, name));
    if (source === null) {
      assert.equal(translation, null);
      delete row.messages[key];
    } else {
      assert(typeof translation === "string" && translation.trim(), key);
      row.messages[key] = translation;
    }
  }
}
// Validate the whole batch before touching any file.
// 整批校验通过后才写入，不能用旧的导出覆盖新的人工修订。
const writes = new Map();
for (const [file, { messages, raw, code }] of files) {
  const name = file.split("/").at(-1);
  const base = files.get(join(dir, source, name)).messages;
  const ordered = Object.fromEntries(
    Object.keys(base).map((key) => [key, messages[key]]),
  );
  const t = createTranslator({
    locale: code,
    messages: ordered,
    onError(e) {
      throw e;
    },
  });
  const args = (s) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();
  for (const [key, value] of Object.entries(ordered)) {
    const id = file + " / " + key;
    assert(value?.trim() && !/[�⁇]|<unk>/.test(value), id);
    if (![source, "zh-TW", "ja"].includes(code))
      assert(!/\p{Script=Han}/u.test(value), id);
    assert.deepEqual(args(value), args(base[key]), id);
    for (const n of value.includes("plural,")
      ? [0, 1, 2, 5, 11, 21, 101]
      : [1]) {
      t(key, Object.fromEntries(args(value).map((k) => [k, n])));
    }
  }
  if (
    code !== source &&
    JSON.stringify(ordered) !== JSON.stringify(JSON.parse(raw))
  )
    writes.set(file, encode(ordered));
}
if (command === "import") {
  writes.set(manifest, encode(next));
  for (const [file, data] of writes) {
    const tmp = file + "." + process.pid + ".tmp";
    writeFileSync(tmp, data, { flag: "wx" });
    renameSync(tmp, file);
  }
}
console.log(
  root +
    ": " +
    files.size +
    " files, " +
    [...files.values()].reduce(
      (sum, x) => sum + Object.keys(x.messages).length,
      0,
    ) +
    " messages",
);
