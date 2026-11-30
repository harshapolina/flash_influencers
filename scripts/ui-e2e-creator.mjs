#!/usr/bin/env node
import fs from "fs";

const wsUrl = fs.readFileSync("/tmp/ws.txt", "utf8").trim();
const token = fs.readFileSync("/tmp/ct.txt", "utf8").trim();
const mode = process.argv[2] || "creator-ui";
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
  creatorHome: /AVAILABLE BALANCE|GOOD MORNING/i.test(document.body.innerText),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,160)
})`);

// Tap Opportunities via bottom nav text/aria
out.oppNav = await call(`(() => {
  const b = [...document.querySelectorAll("button")].find(x => /Opportunities/i.test(x.textContent||"") || (x.getAttribute("aria-label")||"").includes("Opportunities"));
  if (!b) return { ok:false };
  b.click(); return { ok:true };
})()`);
await new Promise((r) => setTimeout(r, 1000));
out.oppScreen = await call(`({
  title: /Opportunities/i.test(document.body.innerText),
  requestCard: /NEW BRAND REQUEST|Accept request/i.test(document.body.innerText),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,220)
})`);

out.acceptRequest = await call(`(() => {
  const b = [...document.querySelectorAll("button")].find(x => /Accept request/i.test(x.textContent||""));
  if (!b) return { ok:false };
  b.click(); return { ok:true };
})()`);
await new Promise((r) => setTimeout(r, 900));
out.afterAccept = await call(`({
  chat: /chat|Message|Accepted/i.test(document.body.innerText),
  sheet: !!document.querySelector(".sheet-layer, .creator-chat-sheet, .chat-sheet"),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,220)
})`);

// Work tab
out.workNav = await call(`(() => {
  const b = [...document.querySelectorAll("button")].find(x => /^\\s*Work\\s*$/i.test(x.textContent||"") || (x.getAttribute("aria-label")||"")==="Work");
  // fallback: 3rd dock button
  const dock = document.querySelectorAll(".creator-bottom-nav button");
  const target = b || dock[2];
  if (!target) return { ok:false };
  target.click(); return { ok:true };
})()`);
await new Promise((r) => setTimeout(r, 1100));
out.workScreen = await call(`({
  title: /Campaigns|MY WORK/i.test(document.body.innerText),
  otp: /Enter start OTP|Start collaboration|Generate start OTP|start OTP/i.test(document.body.innerText),
  applications: /Applications|Accept & agree|Decline/i.test(document.body.innerText),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,280)
})`);

// Notifications on creator
out.homeNav = await call(`(() => {
  const dock = document.querySelectorAll(".creator-bottom-nav button");
  if (dock[0]) dock[0].click();
  return !!dock[0];
})()`);
await new Promise((r) => setTimeout(r, 800));
out.creatorNotif = await call(`(() => {
  const btn = document.querySelector('[aria-label="Open notifications"]');
  if (!btn) return { ok:false };
  btn.click();
  return { ok:true };
})()`);
await new Promise((r) => setTimeout(r, 900));
out.creatorNotifUI = await call(`({
  title: /Notifications/i.test(document.body.innerText),
  feed: !!document.querySelector(".notification-feed"),
  snippet: document.body.innerText.replace(/\\s+/g," ").slice(0,180)
})`);

console.log(JSON.stringify(out, null, 2));
fs.writeFileSync("/tmp/ui_creator_out.json", JSON.stringify(out, null, 2));
ws.close();
