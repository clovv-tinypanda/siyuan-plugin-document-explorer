const fs = require("node:fs");
module.exports = {
  entry: "./src/index.ts",
  target: "web",
  devtool: false,
  optimization: { moduleIds: "natural" },
  output: {
    filename: "index.js",
    library: { type: "commonjs2", export: "default" },
  },
  externals: { siyuan: "commonjs siyuan" },
  resolve: { extensions: [".ts", ".js"] },
  module: { rules: [{ test: /\.ts$/, loader: "ts-loader" }] },
  plugins: [
    {
      apply(compiler) {
        compiler.hooks.afterEmit.tap("assets", (compilation) => {
          for (const file of [
            "plugin.json",
            "README.md",
            "LICENSE",
            "README.zh-CN.md",
            "icon.png",
            "preview.png",
            "i18n/zh-CN.json",
            "i18n/en.json",
            "src/index.css",
          ]) {
            const path = require("node:path").resolve(file);
            compilation.fileDependencies.add(path);
            if (fs.existsSync(path))
              fs.cpSync(path, "dist/" + file.replace("src/", ""));
          }
        });
      },
    },
  ],
};
