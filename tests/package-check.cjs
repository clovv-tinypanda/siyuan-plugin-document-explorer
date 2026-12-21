const fs = require("node:fs");
const assert = require("node:assert/strict");
const { unzipSync } = require("fflate");
const { createHash } = require("node:crypto");
const pkg = require("../package.json");
const p = require("../plugin.json");
const zip = fs.readFileSync("package.zip");
const archive = unzipSync(zip);
const expected = [
  "plugin.json",
  "index.js",
  "index.css",
  "LICENSE",
  "README.md",
  "README.zh-CN.md",
  "i18n/en.json",
  "i18n/zh-CN.json",
  "icon.png",
  "preview.png",
];
assert.deepEqual(Object.keys(archive).sort(), expected.sort());
for (const file of expected) {
  const data = Buffer.from(archive[file]);
  assert.ok(data.length > 0, file);
  const source =
    file === "index.js"
      ? "dist/index.js"
      : file === "index.css"
        ? "src/index.css"
        : file;
  assert.ok(data.equals(fs.readFileSync(source)), file);
}
assert.equal(p.name, pkg.name);
assert.equal(p.version, pkg.version);
assert.match(p.version, /^\d+\.\d+\.\d+$/);
assert.equal(p.url, "https://github.com/" + p.author + "/" + p.name);
assert.equal(p.url, pkg.repository);
assert.equal(pkg.license, "MIT");
for (const key of ["default", "zh-CN"]) {
  assert.ok(p.displayName[key] && p.description[key] && archive[p.readme[key]]);
}
const en = require("../i18n/en.json"),
  zh = require("../i18n/zh-CN.json");
assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
for (const key of Object.keys(en))
  assert.ok(en[key].trim() && zh[key].trim(), key);
for (const [file, w, h, kb] of [
  [p.icon, 160, 160, 20],
  [p.preview, 1024, 768, 200],
]) {
  const png = Buffer.from(archive[file]);
  assert.equal(png.readUInt32BE(0), 0x89504e47);
  assert.equal(png.readUInt32BE(16), w);
  assert.equal(png.readUInt32BE(20), h);
  assert.ok(png.length <= kb * 1024);
}
console.log(
  p.name,
  p.version,
  zip.length,
  "bytes",
  createHash("sha256").update(zip).digest("hex"),
);
