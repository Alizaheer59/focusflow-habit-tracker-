#!/usr/bin/env node
/* FocusFlow server — zero-dependency Node server.
   Serves the PWA in public/ and a tiny JSON API for sync + body-doubling.
   Data lives in data/db.json (created on first run). Set PORT to override 3000. */
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const PORT = process.env.PORT || 3000;

const PRESET_HABITS = [
  { name: "Wake up & sunlight walk", icon: "🌅", category: "Health", target: 1, unit: "", times: ["07:30"], tiny: "2 minutes outside the door" },
  { name: "Exercise / movement", icon: "🏃", category: "Health", target: 1, unit: "", times: ["08:30"], tiny: "5 squats or stretch for 2 min" },
  { name: "Drink water", icon: "💧", category: "Health", target: 8, unit: "glasses", times: ["09:00", "13:00", "17:00", "21:00"], tiny: "Drink 1 small sip now" },
  { name: "Deep work block", icon: "🎯", category: "Work", target: 1, unit: "", times: ["10:00"], tiny: "Open the document for 2 min" },
  { name: "Inbox zero-ish (reply mails)", icon: "📧", category: "Work", target: 1, unit: "", times: ["11:30"], tiny: "Reply to just 1 email" },
  { name: "Post content (LinkedIn/social)", icon: "📣", category: "Work", target: 1, unit: "", times: ["12:30"], tiny: "Write 1 line of the caption" },
  { name: "Client follow-ups", icon: "📞", category: "Work", target: 1, unit: "", times: ["16:00"], tiny: "Send 1 follow-up message" },
  { name: "Learn something (AI/marketing)", icon: "📚", category: "Growth", target: 1, unit: "", times: ["19:00"], tiny: "Watch a 2-minute tutorial" },
  { name: "Wind down — phone away", icon: "🌙", category: "Night", target: 1, unit: "", times: ["22:00"], tiny: "Put phone on charge outside the room" },
  { name: "Sleep by 11 PM", icon: "😴", category: "Night", target: 1, unit: "", times: ["23:00"], tiny: "Dim the lights right now" },
  { name: "Fajr prayer", icon: "🕌", category: "Prayers", target: 1, unit: "", times: ["05:20"], tiny: "Pray on time — adjust time to your mosque" },
  { name: "Dhuhr prayer", icon: "🕌", category: "Prayers", target: 1, unit: "", times: ["12:05"], tiny: "On Friday: Jumu'ah prayer" },
  { name: "Asr prayer", icon: "🕌", category: "Prayers", target: 1, unit: "", times: ["15:50"], tiny: "Pray on time — adjust time to your mosque" },
  { name: "Maghrib prayer", icon: "🕌", category: "Prayers", target: 1, unit: "", times: ["18:00"], tiny: "Pray on time — adjust time to your mosque" },
  { name: "Isha prayer", icon: "🕌", category: "Prayers", target: 1, unit: "", times: ["19:15"], tiny: "Pray on time — adjust time to your mosque" },
];

function uid(prefix) {
  return prefix + "-" + crypto.randomBytes(6).toString("hex");
}
function sessionCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function defaultDB() {
  return {
    updatedAt: new Date().toISOString(),
    habits: PRESET_HABITS.map(function (h) {
      return Object.assign({ id: uid("habit"), active: true }, h);
    }),
    checkins: {},
    settings: { name: "", partnerName: "", partnerPhone: "", sound: true, vibration: true },
    jobs: [],
    sessions: [],
  };
}

function loadDB() {
  try {
    const raw = fs.readFileSync(DB_PATH, "utf8");
    const db = JSON.parse(raw);
    if (!db || !Array.isArray(db.habits)) return defaultDB();
    db.checkins = db.checkins || {};
    db.settings = db.settings || { name: "", partnerName: "", partnerPhone: "", sound: true, vibration: true };
    db.sessions = db.sessions || [];
    db.jobs = db.jobs || [];
    // migration: add prayer habits to existing databases
    PRESET_HABITS.filter(function (h) { return h.category === "Prayers"; }).forEach(function (preset) {
      var exists = db.habits.some(function (h) { return h.name === preset.name; });
      if (!exists) db.habits.push(Object.assign({ id: uid("habit"), active: true }, preset));
    });
    return db;
  } catch (_) {
    return defaultDB();
  }
}

let db = loadDB();
function saveDB() {
  db.updatedAt = new Date().toISOString();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH);
}
saveDB();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function sendJSON(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise(function (resolve) {
    let data = "";
    req.on("data", function (c) {
      data += c;
      if (data.length > 2_000_000) req.destroy();
    });
    req.on("end", function () {
      try { resolve(data ? JSON.parse(data) : {}); } catch (_) { resolve({}); }
    });
    req.on("error", function () { resolve({}); });
  });
}

function publicState() {
  return {
    updatedAt: db.updatedAt,
    habits: db.habits,
    checkins: db.checkins,
    settings: db.settings,
    jobs: db.jobs || [],
  };
}

function activeSessions() {
  const now = Date.now();
  return db.sessions.filter(function (s) {
    return !s.endedAt && now - new Date(s.startedAt).getTime() < 6 * 60 * 60 * 1000;
  });
}

function extractText(obj) {
  if (obj == null) return "";
  if (typeof obj === "string") return obj;
  if (Array.isArray(obj)) return obj.map(extractText).filter(Boolean).join("\n");
  if (typeof obj === "object") {
    if (typeof obj.text === "string") return obj.text;
    const parts = [];
    for (const k of ["content", "output", "parts", "candidates", "children"]) {
      if (k in obj) { const t = extractText(obj[k]); if (t) parts.push(t); }
    }
    return parts.join("\n");
  }
  return "";
}

async function handleAPI(req, res, pathname) {
  if (req.method === "OPTIONS") { sendJSON(res, 204, {}); return; }

  if (pathname === "/api/health") { sendJSON(res, 200, { ok: true, app: "focusflow", time: new Date().toISOString() }); return; }

  // AI Mentor proxy: server holds GEMINI_API_KEY in env (Render dashboard),
  // never in code/repo. App calls this first, falls back to built-in coach.
  if (pathname === "/api/mentor" && req.method === "POST") {
    const apiKey = process.env.GEMINI_API_KEY || "";
    if (!apiKey) { sendJSON(res, 503, { error: "GEMINI_API_KEY not set on server" }); return; }
    const body = await readBody(req);
    const prompt = String(body.prompt || "").slice(0, 6000);
    if (!prompt) { sendJSON(res, 400, { error: "prompt required" }); return; }
    try {
      const models = [...new Set([process.env.GEMINI_MODEL || "gemini-4-hydrogen", "gemini-2.5-flash", "gemini-2.0-flash"])];
      let lastStatus = 0, lastDetail = "";
      for (const model of models) {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 30000);
        let up;
        try {
          up = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ model: model, input: prompt }),
            signal: ctrl.signal,
          });
        } catch (e) {
          clearTimeout(to);
          lastStatus = 0; lastDetail = "request failed";
          continue;
        }
        clearTimeout(to);
        const data = await up.json().catch(() => ({}));
        if (up.ok) {
          const text = extractText(data).trim();
          if (text) { sendJSON(res, 200, { text: text.slice(0, 4000), model: model }); return; }
          lastStatus = 502; lastDetail = "empty response";
          continue;
        }
        lastStatus = up.status;
        lastDetail = String((data && data.error && data.error.message) || "").slice(0, 220);
        if (![404, 503, 429].includes(up.status)) break; // auth/bad-request won't help another model
      }
      sendJSON(res, 502, { error: "Gemini upstream " + lastStatus, detail: lastDetail });
    } catch (e) {
      sendJSON(res, 502, { error: "Gemini request failed" });
    }
    return;
  }

  if (pathname === "/api/state" && req.method === "GET") { sendJSON(res, 200, publicState()); return; }

  if (pathname === "/api/state" && req.method === "POST") {
    const body = await readBody(req);
    if (Array.isArray(body.habits)) db.habits = body.habits;
    if (body.checkins && typeof body.checkins === "object") db.checkins = body.checkins;
    if (body.settings && typeof body.settings === "object") db.settings = body.settings;
    if (Array.isArray(body.jobs)) db.jobs = body.jobs;
    saveDB();
    sendJSON(res, 200, { ok: true, updatedAt: db.updatedAt });
    return;
  }

  if (pathname === "/api/sessions" && req.method === "GET") {
    sendJSON(res, 200, { sessions: activeSessions() });
    return;
  }

  if (pathname === "/api/sessions" && req.method === "POST") {
    const body = await readBody(req);
    const session = {
      id: uid("session"),
      code: sessionCode(),
      intention: String(body.intention || "Focus session").slice(0, 200),
      durationMin: Math.max(1, Math.min(480, parseInt(body.durationMin, 10) || 25)),
      startedAt: new Date().toISOString(),
      endedAt: null,
      checkins: 0,
      participants: [
        { name: String(body.partnerName || "Me").slice(0, 60), role: "host", lastSeen: new Date().toISOString() },
      ],
    };
    db.sessions.push(session);
    db.sessions = db.sessions.slice(-50);
    saveDB();
    sendJSON(res, 201, session);
    return;
  }

  const m = pathname.match(/^\/api\/sessions\/([^/]+)\/(join|heartbeat|end)$/);
  if (m && req.method === "POST") {
    const body = await readBody(req);
    const session = db.sessions.find(function (s) { return s.id === m[1] || s.code === m[1]; });
    if (!session) { sendJSON(res, 404, { error: "session not found" }); return; }
    const name = String(body.name || body.partnerName || "Guest").slice(0, 60);
    if (m[2] === "join") {
      const exists = session.participants.some(function (p) { return p.name.toLowerCase() === name.toLowerCase(); });
      if (!exists) session.participants.push({ name: name, role: "guest", lastSeen: new Date().toISOString() });
    } else if (m[2] === "heartbeat") {
      let p = session.participants.find(function (x) { return x.name.toLowerCase() === name.toLowerCase(); });
      if (!p) { p = { name: name, role: "guest", lastSeen: new Date().toISOString() }; session.participants.push(p); }
      p.lastSeen = new Date().toISOString();
      if (body.checkingIn) session.checkins += 1;
    } else if (m[2] === "end") {
      session.endedAt = new Date().toISOString();
    }
    saveDB();
    sendJSON(res, 200, session);
    return;
  }

  sendJSON(res, 404, { error: "unknown API route" });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const cache = rel === "sw.js" || rel === "index.html" ? "no-cache" : "public, max-age=86400";
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": cache });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async function (req, res) {
  try {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;
    if (pathname.startsWith("/api/")) {
      await handleAPI(req, res, pathname);
    } else {
      serveStatic(req, res, pathname);
    }
  } catch (err) {
    if (!res.headersSent) sendJSON(res, 500, { error: String(err && err.message || err) });
  }
});

server.listen(PORT, "0.0.0.0", function () {
  console.log("FocusFlow running on http://0.0.0.0:" + PORT);
  console.log("Open on this Mac:  http://localhost:" + PORT);
  console.log("Open on your phone (same Wi-Fi):  http://<MAC-IP>:" + PORT + "  — see README for the HTTPS/install steps.");
});
