#!/usr/bin/env node
import fs from "fs";

const wsUrl = fs.readFileSync("/tmp/ws.txt", "utf8").trim();
const token = fs.readFileSync("/tmp/bt.txt", "utf8").trim();
const mode = process.argv[2] || "brand-ui";

const ws = new WebSocket(wsUrl);
let nextId = 1;

function call(expr) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout ${id}`)), 15000);
    const handler = (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id !== id) return;
      clearTimeout(timer);
      ws.removeEventListener("message", handler);
      if (d.result?.exceptionDetails) {
        resolve({ __err: d.result.exceptionDetails.text || d.result.exceptionDetails.exception?.description });
        return;
      }
      resolve(d.result?.result?.value ?? d.result?.value);
    };
    ws.addEventListener("message", handler);
    ws.send(
      JSON.stringify({
        id,
        method: "Runtime.evaluate",
        params: { expression: expr, awaitPromise: true, returnByValue: true },
      }),
    );
  });
}

await new Promise((r) => {
  if (ws.readyState === 1) r();
  else ws.addEventListener("open", r);
});

if (mode === "inject") {
  await call(
    `localStorage.setItem("orbitly.token", ${JSON.stringify(token)}); localStorage.setItem("orbitly.token.savedAt", String(Date.now())); location.reload(); "ok"`,
  );
  console.log(JSON.stringify({ injected: true }));
  ws.close();
  process.exit(0);
}

const out = {};
out.state = await call(`({
  brand: document.body.innerText.includes("WORKSPACE"),
  creator: /GOOD MORNING|AVAILABLE BALANCE|Aarohi/i.test(document.body.innerText),
  login: /Log in/i.test(document.body.innerText),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,180)
})`);

out.notifClick = await call(`(() => {
  const btn = document.querySelector('[aria-label="Open notifications"]')
    || [...document.querySelectorAll("button")].find(b => (b.getAttribute("aria-label")||"").toLowerCase().includes("notification"));
  if (!btn) return { ok:false, reason:"no-bell" };
  btn.click();
  return { ok:true };
})()`);
await new Promise((r) => setTimeout(r, 900));
out.notifUI = await call(`({
  title: /Notifications/i.test(document.body.innerText),
  feed: !!document.querySelector(".notification-feed"),
  layer: !!document.querySelector(".prototype-flow-layer, .flow-screen"),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,220)
})`);
out.notifItem = await call(`(() => {
  const item = document.querySelector(".notification-feed button");
  if (!item) return false;
  item.click();
  return true;
})()`);
await new Promise((r) => setTimeout(r, 700));
out.toast = await call(`({
  toast: document.querySelector(".flow-toast")?.textContent?.trim() || null,
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,160)
})`);

await call(`(() => {
  const b = document.querySelector(".flow-back, .flow-header button, [aria-label='Back']");
  if (b) b.click();
  return !!b;
})()`);
await new Promise((r) => setTimeout(r, 800));

out.search = await call(`(() => {
  const b = [...document.querySelectorAll("button")].find(x => /Search now/i.test(x.textContent||""));
  if (!b) return { ok:false };
  b.click();
  return { ok:true };
})()`);
await new Promise((r) => setTimeout(r, 1600));
out.afterSearch = await call(`({
  preference: !!document.querySelector(".preference-layer, .match-loader-layer, .instant-deck-layer"),
  sheet: !!document.querySelector(".sheet-layer, .booking-sheet"),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,260)
})`);

console.log(JSON.stringify(out, null, 2));
fs.writeFileSync("/tmp/ui_e2e_out.json", JSON.stringify(out, null, 2));
ws.close();
