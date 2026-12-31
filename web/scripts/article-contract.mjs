import { readFile, writeFile } from "node:fs/promises";

const { definitions } = JSON.parse(
  await readFile(
    new URL("../../api/swagger/docs/swagger.json", import.meta.url),
    "utf8",
  ),
);

// Swagger 2 omits Go's omitempty and nil slice/pointer semantics.
// Swagger 2 不包含 Go 省略空值、空切片及指针的序列化信息。
const optional = new Set([
  "autosave",
  "available_locales",
  "cover_generation",
  "cover_public",
  "media_count",
  "properties",
  "requested_locale",
  "resolved_locale",
  "source_locale",
  "version",
]);
const nullable = new Set(["published_at", "tags"]);

function fieldType(field) {
  switch (field.type) {
    case "array":
      return fieldType(field.items) + "[]";
    case "integer":
    case "number":
      return "number";
    case "boolean":
    case "string":
      return field.type;
    default:
      throw new Error("Unsupported article field: " + JSON.stringify(field));
  }
}

function declaration(name) {
  const { properties, required = [] } = definitions["v1." + name];
  const fields = Object.entries(properties).map(([key, field]) => {
    const response = name === "ArticleResponse";
    const omit = response ? optional.has(key) : !required.includes(key);
    const type =
      fieldType(field) + (response && nullable.has(key) ? " | null" : "");
    return "  " + key + (omit ? "?" : "") + ": " + type + ";";
  });
  return "export type " + name + " = {\n" + fields.join("\n") + "\n};\n";
}

const content = ["ArticleResponse", "PublishRequest"]
  .map(declaration)
  .join("\n");
const output = new URL("../src/lib/api/article.generated.ts", import.meta.url);
await writeFile(output, content);
