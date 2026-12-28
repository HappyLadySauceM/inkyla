import assert from "node:assert/strict";
import { test } from "node:test";
import { licenseFlags } from "./license-flags.mjs";

test("license pins are paired, validated and never parsed as extra linker flags", () => {
  const url = "https://issuer.example:443/api";
  const key = Buffer.alloc(32, 1).toString("base64url");
  const flags = (endpoint, value) => licenseFlags({
    KC_BUILD_LICENSE_URL: endpoint,
    KC_BUILD_LICENSE_PUBLIC_KEY: value,
  });
  assert.equal(flags("", ""), "");
  assert.match(flags(url, key), /LicenseEndpoint=https:\/\/issuer.example:443\/api -X [^ ]+\.LicensePublicKey=/);
  for (const bad of ["", url + " -X malicious=true", url + "\n", "http://issuer.example", "https://issuer.example:65536", url + "?p=1", "https://u@issuer.example"]) {
    assert.throws(() => flags(bad, key));
  }
  for (const bad of ["", key.slice(1), key+"=", key+"\n", key+" -X other=true"]) assert.throws(() => flags(url,bad));
});
