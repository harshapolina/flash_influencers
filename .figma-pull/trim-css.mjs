import fs from "node:fs";

const localPath = "src/index.css";
const lines = fs.readFileSync(localPath, "utf8").split(/\r?\n/);
const cut = lines.findIndex((line, index) => index > 100 && line.includes("@import url("));
if (cut < 0) throw new Error("append start not found");
const cleaned = lines.slice(0, cut).filter((line) => line !== "\\n");
const fig = fs.readFileSync(".figma-pull/index.css", "utf8").split(/\r?\n/);
const start = fig.findIndex((line) => line.includes("Brand marketplace home inspired"));
if (start < 0) throw new Error("theme block not found");
const next = [...cleaned, "", ...fig.slice(start), ""].join("\n");
fs.writeFileSync(localPath, next);
console.log({ cut, kept: cleaned.length, themeLines: fig.length - start, start });
