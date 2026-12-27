import { cp, readdir, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Next's standalone server requires its static assets beside the traced server output.
// Next 独立服务需要静态资源与追踪后的服务输出一起交付。
const root = fileURLToPath(new URL("..", import.meta.url));
await cp(
  resolve(root, ".next/static"),
  resolve(root, ".next/standalone/.next/static"),
  { recursive: true },
);
await cp(resolve(root, "public"), resolve(root, ".next/standalone/public"), {
  recursive: true,
});

// Keep debugging maps in the build workspace only.
// 调试映射仅保留在构建工作区。
const bundle = resolve(root, ".next/standalone");
for (const folder of [".next/server", ".next/static", "public"]) {
  const dir = resolve(bundle, folder);
  for (const file of await readdir(dir, { recursive: true })) {
    if (!file.endsWith(".map")) continue;
    if (folder !== ".next/server")
      throw new Error(`Unexpected public source map: ${folder}/${file}`);
    await unlink(resolve(dir, file));
  }
}
