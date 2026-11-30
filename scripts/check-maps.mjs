#!/usr/bin/env node
/** Smoke-test Orbitly places/maps providers. */
const API = process.env.API_URL || "http://127.0.0.1:3001/api";

async function req(path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} ${res.status}: ${data.error || JSON.stringify(data)}`);
  return data;
}

const brand = await req("/auth/login", {
  method: "POST",
  body: { email: "neha@theloom.in", password: "orbitly2025" },
});
const status = await req("/places/status", { token: brand.token });
const search = await req("/places?q=Bandra%20West%20Mumbai", { token: brand.token });
const reverse = await req("/places/reverse?lat=19.0596&lon=72.8295", { token: brand.token });
const geocode = await req("/places/geocode?q=Worli%20Mumbai", { token: brand.token });

console.log(
  JSON.stringify(
    {
      status,
      search: { provider: search.provider, count: search.places?.length, first: search.places?.[0]?.label },
      reverse: reverse.place?.label,
      geocode: geocode.place?.label,
    },
    null,
    2,
  ),
);
