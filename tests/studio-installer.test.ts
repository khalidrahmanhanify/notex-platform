import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { installer } from "../apps/studio/scripts/installer.mjs";

const { Arch } = createRequire(new URL("../apps/studio/package.json", import.meta.url))("electron-builder");

for (const [os, arch, format] of [
  ["darwin", "arm64", "dmg"],
  ["darwin", "x64", "dmg"],
  ["win32", "x64", "nsis"],
]) {
  test(`Studio packages ${os}/${arch} as ${format}`, () => {
    const { targets, extension } = installer(os, arch);
    const [[platform, builds]] = targets;
    assert.equal(platform.nodeName, os);
    assert.deepEqual([...builds], [[Arch[arch], [format]]]);
    assert.equal(extension, format === "dmg" ? ".dmg" : ".exe");
  });
}

test("unsupported platforms fail before building", () => {
  assert.throws(() => installer("linux", "x64"), /Cannot package Studio/);
});
