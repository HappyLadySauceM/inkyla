import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Go parses -ldflags again. Only emit space-free, strictly validated issuer values.
// Go 会再次解析 -ldflags，因此仅允许经过严格校验且不含空白的签发器配置。
export function licenseFlags(env) {
  const url = env.KC_BUILD_LICENSE_URL ?? "";
  const key = env.KC_BUILD_LICENSE_PUBLIC_KEY ?? "";
  if (!url && !key) return "";
  if (
    !/^https:\/\/[a-zA-Z0-9.-]+(?::[0-9]{1,5})?(?:\/[a-zA-Z0-9_/-]*)?$/.test(url) ||
    !URL.canParse(url) ||
    !/^[a-zA-Z0-9_-]{43}$/.test(key) ||
    Buffer.from(key, "base64url").toString("base64url") !== key
  ) throw new Error("Expected an HTTPS issuer and a base64url Ed25519 public key");
  const pkg = "github.com/HappyLadySauceM/inkyla/pkg/version";
  return `-X ${pkg}.LicenseEndpoint=${url} -X ${pkg}.LicensePublicKey=${key}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(licenseFlags(process.env));
}
