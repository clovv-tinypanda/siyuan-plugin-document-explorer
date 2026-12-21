const fs = require("node:fs");
const { zipSync } = require("fflate");
const files = [
  "index.js",
  "index.css",
  "plugin.json",
  "i18n/en.json",
  "i18n/zh-CN.json",
  "README.md",
  "LICENSE",
  "README.zh-CN.md",
  "icon.png",
  "preview.png",
];
const contents = Object.fromEntries(
  files.map((file) => [file, fs.readFileSync("dist/" + file)]),
);
fs.writeFileSync(
  "package.zip",
  zipSync(contents, { mtime: new Date(2026, 0, 1), level: 9 }),
);
