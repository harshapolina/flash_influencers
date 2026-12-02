import fs from "node:fs";

const path = "src/features/creator/screens.tsx";
const src = fs.readFileSync(path, "utf8");
const marker = "const matched = campaigns.slice(0, 8);";
const start = src.indexOf(marker);
const end = src.indexOf("function formatSocialCount");
if (start < 0 || end < 0) throw new Error(`markers ${start} ${end}`);
const insert = fs.readFileSync(".figma-pull/creator-home-return.tsx", "utf8").replace(/\s+$/, "");
const next = src.slice(0, start) + marker + "\n\n" + insert + "\n\n" + src.slice(end);
fs.writeFileSync(path, next);
console.log("spliced", { start, end, nextLen: next.length });
