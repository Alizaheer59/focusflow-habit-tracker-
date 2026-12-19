/* FocusFlow — ADHD-friendly habit tracker.
   Local-first (localStorage) + optional sync to the tiny Node server in ../server.js.
   Alarms: sound + vibration + full-screen overlay + Notification API. */
"use strict";

var STORE_KEY = "focusflow-v1";
var RESET_AT = "2026-12-13"; // seed marker (also used for testability)

function $(id) { return document.getElementById(id); }
function uid(p) { return p + "-" + Math.random().toString(16).slice(2, 10); }
function pad2(n) { return String(n).padStart(2, "0"); }
function todayKey(d) {
  d = d || new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}
function prettyDay(d) {
  return d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
}
function prettyDate(iso) {
  if (!iso) return "—";
  var d = new Date(iso + "T00:00:00");
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function clampCount(habit, n) {
  var t = Math.max(1, parseInt(habit.target, 10) || 1);
  return Math.max(0, Math.min(t, n || 0));
}

var PRESETS = [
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
var PRAYER_PRESETS = PRESETS.filter(function (h) { return h.category === "Prayers"; });

function defaultState() {
  return {
    updatedAt: new Date().toISOString(),
    habits: PRESETS.map(function (h) {
      return Object.assign({ id: uid("habit"), active: true }, h);
    }),
    checkins: {},
    settings: { name: "", partnerName: "", partnerPhone: "", sound: true, vibration: true, googleClientId: "", driveAuto: false, geminiKey: "", careerGoal: "AI Digital Marketing & MarTech career — daily posts, job applications, health first" },
    jobs: [],
    mentorChat: [],
    fired: {},
    snoozes: {},
    session: null,
  };
}

function loadState() {
  try {
    var s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && Array.isArray(s.habits)) {
      s.checkins = s.checkins || {}; s.fired = s.fired || {}; s.snoozes = s.snoozes || {};
      s.jobs = s.jobs || [];
      s.settings = Object.assign({ name: "", partnerName: "", partnerPhone: "", sound: true, vibration: true, googleClientId: "", driveAuto: false, geminiKey: "", careerGoal: "AI Digital Marketing & MarTech career — daily posts, job applications, health first" }, s.settings || {});
      s.mentorChat = Array.isArray(s.mentorChat) ? s.mentorChat : [];
      // migration: add the five prayers once (existing habits/history untouched)
      if (!s.prayersV2) {
        PRAYER_PRESETS.forEach(function (preset) {
          var exists = s.habits.some(function (h) { return h.name === preset.name; });
          if (!exists) s.habits.push(Object.assign({ id: uid("habit"), active: true }, preset));
        });
        s.prayersV2 = true;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) {}
      }
      // migration: daily social-posting habit (18:30 reminder)
      if (!s.socialV1) {
        var hasSocial = (s.habits || []).some(function (h) { return (h.name || "").toLowerCase().indexOf("post on social media") !== -1; });
        if (!hasSocial) {
          s.habits.push({ id: uid("habit"), active: true, name: "Post on social media (daily content)", icon: "📣", category: "Work", target: 1, unit: "", times: ["18:30"], tiny: "Write 1 hook line — today's pack is ready in the Today tab" });
        }
        s.socialV1 = true;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) {}
      }
      return s;
    }
  } catch (e) { /* fall through */ }
  return defaultState();
}

var state = loadState();
var syncTimer = null;
function save() {
  state.updatedAt = new Date().toISOString();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* full/blocked */ }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(function () {
    pushRemote();
    scheduleNativeReminders();
    scheduleDriveAuto();
  }, 700);
}
function pushRemote() {
  fetch("/api/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ habits: state.habits, checkins: state.checkins, settings: state.settings, jobs: state.jobs || [] }),
  }).catch(function () { /* offline / LAN only — local data is safe */ });
}
function pullRemote() {
  var ctrl = ("AbortController" in window) ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 2500) : null;
  return fetch("/api/state", { signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { if (!r.ok) throw new Error("bad"); return r.json(); })
    .then(function (remote) {
      if (timer) clearTimeout(timer);
      if (remote && Array.isArray(remote.habits) && remote.habits.length) {
        var remoteNewer = !state.updatedAt || (remote.updatedAt && remote.updatedAt > state.updatedAt);
        var localEmpty = !state.habits || !Object.keys(state.checkins).length && state.habits.length <= PRESETS.length && !localStorage.getItem(STORE_KEY + "-seen");
        if (remoteNewer || localEmpty) {
          state.habits = remote.habits;
          state.checkins = remote.checkins || {};
          state.jobs = remote.jobs || state.jobs || [];
          state.settings = Object.assign(state.settings, remote.settings || {});
          state.updatedAt = remote.updatedAt || state.updatedAt;
          try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
        }
      }
    })
    .catch(function () { /* server unreachable — stay local-first */ });
}

/* ---------------- check-ins ---------------- */
function getCount(habitId, dateKey) {
  var day = state.checkins[habitId];
  return day && typeof day[dateKey] === "number" ? day[dateKey] : 0;
}
function setCount(habitId, dateKey, n) {
  if (!state.checkins[habitId]) state.checkins[habitId] = {};
  state.checkins[habitId][dateKey] = n;
}
function habitById(id) {
  return state.habits.filter(function (h) { return h.id === id; })[0];
}
function activeHabits() { return state.habits.filter(function (h) { return h.active !== false; }); }
function isDone(habit, dateKey) { return getCount(habit.id, dateKey) >= Math.max(1, habit.target || 1); }

function dayProgress(dateKey) {
  var hs = activeHabits();
  if (!hs.length) return { pct: 0, done: 0, total: 0 };
  var got = 0, want = 0, done = 0;
  hs.forEach(function (h) {
    var t = Math.max(1, h.target || 1);
    want += t; got += Math.min(getCount(h.id, dateKey), t);
    if (isDone(h, dateKey)) done++;
  });
  return { pct: want ? Math.round(got / want * 100) : 0, done: done, total: hs.length };
}

function toast(msg, ms) {
  var el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._t);
  el._t = setTimeout(function () { el.classList.add("hidden"); }, ms || 2600);
}
function confetti() {
  var emojis = ["🎉", "⭐", "💜", "✅", "🔥"];
  for (var i = 0; i < 16; i++) {
    var s = document.createElement("span");
    s.className = "confetti";
    s.textContent = emojis[i % emojis.length];
    s.style.left = (5 + Math.random() * 90) + "vw";
    s.style.top = "-30px";
    s.style.animationDelay = (Math.random() * 0.35) + "s";
    document.body.appendChild(s);
    setTimeout((function (node) { return function () { node.remove(); }; })(s), 2200);
  }
}

/* ---------------- sound + vibration + notifications ---------------- */
var audioCtx = null;
function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) { /* no audio */ }
}
function playAlarmSound() {
  if (!state.settings.sound) return;
  ensureAudio();
  if (!audioCtx) return;
  var now = audioCtx.currentTime;
  [880, 880, 1174, 880, 1174, 1568].forEach(function (freq, i) {
    var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = "sine"; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + i * 0.22);
    gain.gain.exponentialRampToValueAtTime(0.35, now + i * 0.22 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.22 + 0.19);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(now + i * 0.22); osc.stop(now + i * 0.22 + 0.2);
  });
}
function vibrate() {
  if (!state.settings.vibration) return;
  try { if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 500]); } catch (e) {}
}
function notify(title, body) {
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body: body, icon: "icons/icon-192.png", tag: "focusflow-" + Date.now() });
    }
  } catch (e) { /* iOS may restrict when not installed */ }
}

/* ---------------- rendering: Today ---------------- */
function nextUp() {
  var now = new Date(), key = todayKey(now);
  var nowMin = now.getHours() * 60 + now.getMinutes();
  var overdue = null, upcoming = null;
  activeHabits().forEach(function (h) {
    if (isDone(h, key)) return;
    (h.times || []).forEach(function (t) {
      var parts = t.split(":").map(Number);
      var mins = parts[0] * 60 + parts[1];
      var item = { habit: h, time: t, mins: mins };
      if (mins <= nowMin) { if (!overdue || mins > overdue.mins) overdue = item; }
      else if (!upcoming || mins < upcoming.mins) upcoming = item;
    });
  });
  return overdue ? Object.assign(overdue, { label: "Waiting — you can do the tiny version" })
    : upcoming ? Object.assign(upcoming, { label: "Up next" }) : null;
}

function renderNow() {
  var el = $("nowCard"), n = nextUp();
  if (!n) {
    el.innerHTML = "<div class='now-label'>All clear</div><div class='now-name'>Nothing pending 🎉</div>" +
      "<div class='now-time'>Enjoy the moment, or start a body-doubling session in Focus.</div>";
    return;
  }
  el.innerHTML = "<div class='now-label'>" + esc(n.label) + " · " + esc(n.time) + "</div>" +
    "<div class='now-name'>" + esc(n.habit.icon || "✅") + " " + esc(n.habit.name) + "</div>" +
    (n.habit.tiny ? "<div class='habit-tiny'>Tiny version: " + esc(n.habit.tiny) + "</div>" : "");
}

function habitRowHTML(h, key, opts) {
  opts = opts || {};
  var count = getCount(h.id, key);
  var done = isDone(h, key);
  var times = (h.times && h.times.length) ? h.times.join(" · ") : "No alarm";
  var right;
  if (opts.readonly) {
    right = "<div style='font-size:26px'>" + (done ? "✅" : "⏳") + "</div>";
  } else if ((h.target || 1) > 1) {
    right = "<div class='counter'>" +
      "<button type='button' data-act='dec' data-id='" + h.id + "' aria-label='Decrease'>−</button>" +
      "<span class='count'>" + count + "/" + h.target + (h.unit ? " " + esc(h.unit) : "") + "</span>" +
      "<button type='button' data-act='inc' data-id='" + h.id + "' aria-label='Increase'>+</button></div>";
  } else {
    right = "<button type='button' class='check-btn" + (done ? " done" : "") + "' data-act='toggle' data-id='" + h.id + "' aria-label='Mark done'>" + (done ? "✓" : "") + "</button>";
  }
  var streak = 0;
  try { if (!opts.readonly) streak = streakFor(h); } catch (e) {}
  var counterRow = ((h.target || 1) > 1 && !opts.readonly) ? " counter-row" : "";
  return "<div class='habit-row" + counterRow + (done ? " is-done" : "") + "'>" +
    "<div class='habit-icon'>" + esc(h.icon || "✅") + "</div>" +
    "<div class='habit-main'><div class='habit-name'>" + esc(h.name) + (streak >= 1 ? " <span class='streak-badge' title='Current streak'>🔥" + streak + "</span>" : "") + "</div>" +
    "<div class='habit-meta'>" + esc(h.category || "") + (times ? " · ⏰ " + esc(times) : "") + "</div>" +
    (!done && h.tiny ? "<div class='habit-tiny'>Tiny: " + esc(h.tiny) + "</div>" : "") +
    "</div>" + right + "</div>";
}

function renderToday() {
  var key = todayKey();
  var p = dayProgress(key);
  $("dayPct").textContent = p.pct + "%";
  $("dayProgressBar").style.width = p.pct + "%";
  var first = (state.settings.name || "").trim().split(" ")[0];
  $("todayLine").textContent = prettyDay(new Date()) + (first ? " · Hi " + first + " 👋" : "");
  renderNow();

  var hs = activeHabits().slice().sort(function (a, b) {
    var ta = (a.times && a.times[0]) || "99:99", tb = (b.times && b.times[0]) || "99:99";
    return ta < tb ? -1 : 1;
  });
  $("todayList").innerHTML = (hs.length
    ? hs.map(function (h) { return habitRowHTML(h, key, {}); }).join("")
    : "<div class='card'><p class='muted'>No active habits yet. Tap the ＋ below to add your first one.</p></div>") +
    "<button type='button' class='add-tile' id='todayAddTile'>＋ &nbsp;Add a habit</button>";
  $("allDoneCard").classList.toggle("hidden", !(hs.length && p.done === p.total));
  renderSocialPack();
}

function renderManage() {
  var el = $("manageList");
  if (!state.habits.length) {
    el.innerHTML = "<div class='card'><p class='muted'>No habits yet.</p></div>" +
      "<button type='button' class='add-tile' id='manageAddTile'>＋ &nbsp;Add a habit</button>";
    return;
  }
  el.innerHTML = state.habits.map(function (h) {
    return "<div class='habit-row" + (h.active === false ? "' style='opacity:.55" : "") + "'>" +
      "<div class='habit-icon'>" + esc(h.icon || "✅") + "</div>" +
      "<div class='habit-main'><div class='habit-name'>" + esc(h.name) + "</div>" +
      "<div class='habit-meta'>" + esc(h.category || "") + " · ×" + esc(h.target || 1) + (h.unit ? " " + esc(h.unit) : "") +
      " · ⏰ " + esc((h.times || []).join(", ") || "none") + (h.active === false ? " · paused" : "") + "</div>" +
      (h.tiny ? "<div class='habit-tiny'>Tiny: " + esc(h.tiny) + "</div>" : "") +
      "</div><div class='manage-actions'>" +
      "<button type='button' class='icon-btn' data-mact='edit' data-id='" + h.id + "' title='Edit'>✏️</button>" +
      "<button type='button' class='icon-btn' data-mact='pause' data-id='" + h.id + "' title='Pause/resume'>" + (h.active === false ? "▶️" : "⏸️") + "</button>" +
      "<button type='button' class='icon-btn danger' data-mact='del' data-id='" + h.id + "' title='Delete'>🗑️</button>" +
      "</div></div>";
  }).join("") + "<button type='button' class='add-tile' id='manageAddTile'>＋ &nbsp;Add a habit</button>";
}

/* ---------------- stats + report ---------------- */
function celebrateStreak(h) {
  var s = streakFor(h);
  var milestones = [100, 60, 30, 21, 14, 7, 3, 2];
  if (milestones.indexOf(s) !== -1) toast("🔥 " + s + "-day streak — " + h.name + "! Keep going");
  else toast("Done ✓ " + h.name + (s >= 1 ? " · 🔥" + s + " day streak" : ""));
}
function streakFor(h) {
  var streak = 0, d = new Date();
  if (!isDone(h, todayKey(d))) d.setDate(d.getDate() - 1); // allow today pending
  while (true) {
    if (isDone(h, todayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    else break;
    if (streak > 365) break;
  }
  return streak;
}

/* ---- day-by-day history: tap any date, see that whole day ---- */
var selectedDate = todayKey();
function setSelectedDate(key) {
  if (!key) key = todayKey();
  if (key > todayKey()) key = todayKey();
  selectedDate = key;
  var picker = $("dayPicker");
  if (picker) { picker.value = key; picker.max = todayKey(); }
  renderStats();
}
function stepDay(days) {
  var d = new Date(selectedDate + "T00:00:00");
  d.setDate(d.getDate() + days);
  setSelectedDate(todayKey(d));
}
function renderDayDetail() {
  var key = selectedDate || todayKey();
  var isToday = key === todayKey();
  var d = new Date(key + "T00:00:00");
  var p = dayProgress(key);
  var rows = activeHabits().map(function (h) {
    var count = getCount(h.id, key), target = Math.max(1, h.target || 1);
    var status, cls;
    if (count >= target) { status = target > 1 ? "Done ✓ " + count + "/" + target : "Done ✓"; cls = "dd-done"; }
    else if (count > 0) { status = "Partial " + count + "/" + target; cls = "dd-partial"; }
    else { status = isToday ? "Not yet" : "Missed"; cls = "dd-missed"; }
    return "<div class='day-detail-row'><span style='font-size:20px'>" + esc(h.icon || "✅") + "</span>" +
      "<span class='dd-name'>" + esc(h.name) + (h.tiny && count < target ? "<br><span class='muted small'>Tiny: " + esc(h.tiny) + "</span>" : "") + "</span>" +
      "<span class='dd-status " + cls + "'>" + esc(status) + "</span></div>";
  }).join("");
  var dayJobs = (state.jobs || []).filter(function (j) { return j.appliedDate === key || j.followUpDate === key; });
  var jobsHtml = dayJobs.length
    ? "<h4 style='margin:14px 0 4px'>💼 Jobs this day</h4>" + dayJobs.map(function (j) {
        var what = j.appliedDate === key ? "Applied" : "Follow-up";
        return "<div class='day-detail-row'><span>💼</span><span class='dd-name'><strong>" + esc(j.company) + "</strong> — " + esc(j.role) +
          " <span class='muted small'>(" + what + " · " + esc(j.status) + ")</span></span></div>";
      }).join("")
    : "";
  $("dayDetailBody").innerHTML =
    "<div class='row-between' style='margin:10px 0 4px'><strong style='font-size:16px'>" + esc(prettyDay(d)) + "</strong>" +
    "<strong>" + p.pct + "%</strong></div>" +
    "<div class='progress' style='background:#e5e8f0;margin-bottom:10px'><div class='progress-fill' style='width:" + p.pct + "%'></div></div>" +
    (rows || "<p class='muted'>No habits on this day.</p>") + jobsHtml +
    "<p class='muted small' style='margin-top:10px'>✅ Done: " + p.done + "/" + p.total + " habits · Saved permanently in the app by date — this history never expires.</p>";
  var nextBtn = $("nextDayBtn");
  if (nextBtn) nextBtn.disabled = isToday;
}

function renderStats() {
  var heat = $("heatmap"), cells = "";
  var today = new Date();
  for (var i = 34; i >= 0; i--) {
    var d = new Date(today); d.setDate(d.getDate() - i);
    var key = todayKey(d), p = dayProgress(key);
    var hasData = activeHabits().some(function (h) { return getCount(h.id, key) > 0; }) || i === 0;
    var cls = "heat-cell" + (i === 0 ? " today-cell" : "") + (p.pct >= 100 ? " full" : p.pct >= 50 ? " mid" : p.pct > 0 ? " low" : "") + (key === selectedDate ? " selected" : "");
    cells += "<button type='button' class='" + cls + "' data-date='" + key + "' title='" + key + " — " + p.pct + "% (tap to view)' aria-label='View " + key + "'>" + d.getDate() + "</button>";
  }
  heat.innerHTML = cells;

  $("streakList").innerHTML = activeHabits().map(function (h) {
    var s = streakFor(h);
    return "<div class='streak-row'><span>" + esc(h.icon || "✅") + " " + esc(h.name) + "</span><strong>" +
      (s > 0 ? "🔥 " + s + " day" + (s === 1 ? "" : "s") : "—") + "</strong></div>";
  }).join("") || "<p class='muted'>No habits yet.</p>";

  $("dailyReport").textContent = buildReport();
  renderDayDetail();
}

function buildReport() {
  var key = todayKey(), p = dayProgress(key);
  var doneNames = [], leftNames = [];
  activeHabits().forEach(function (h) {
    (isDone(h, key) ? doneNames : leftNames).push((h.icon || "") + " " + h.name);
  });
  var sess = state.session;
  var lines = [
    "📋 FocusFlow — Daily Report",
    prettyDay(new Date()) + " · Progress: " + p.pct + "% (" + p.done + "/" + p.total + " habits)",
    "",
    "Done:",
  ];
  doneNames.forEach(function (n) { lines.push("✅ " + n); });
  if (!doneNames.length) lines.push("— nothing yet (that's okay, one tiny step counts)");
  lines.push("", "Still to do:");
  leftNames.forEach(function (n) { lines.push("⏳ " + n); });
  if (!leftNames.length) lines.push("🎉 Everything done!");
  var jobsToday = (state.jobs || []).filter(function (j) { return j.appliedDate === key; });
  var followDue = (state.jobs || []).filter(function (j) { return j.followUpDate && j.followUpDate <= key && isOpenJob(j); });
  if (jobsToday.length) lines.push("", "💼 Job applications today: " + jobsToday.map(function (j) { return j.company + " (" + j.role + ")"; }).join(", "));
  if (followDue.length) lines.push("⏰ Follow-ups pending: " + followDue.map(function (j) { return j.company; }).join(", "));
  if (sess && sess.intention) lines.push("", "🤝 Body doubling: " + sess.intention + " · check-ins: " + (sess.checkins || 0));
  return lines.join("\n");
}

/* ---------------- jobs tracker ---------------- */
var JOB_FLOW = ["Saved / To Apply", "Applied", "Shortlisted", "Interview", "Offer"];
function daysBetween(fromKey, toKey) {
  var a = new Date(fromKey + "T00:00:00"), b = new Date(toKey + "T00:00:00");
  return Math.round((b - a) / 86400000);
}
function resetJobForm() {
  $("jobForm").reset();
  $("jobId").value = "";
  $("jobAppliedDate").value = todayKey();
  $("jobStatus").value = "Applied";
  $("jobFormTitle").textContent = "Add application";
  $("cancelJobEditBtn").classList.add("hidden");
}
function isOpenJob(j) { return ["Offer", "Rejected"].indexOf(j.status) === -1; }
function renderJobs() {
  var jobs = state.jobs || [];
  var today = todayKey();
  var govt = jobs.filter(function (j) { return j.type === "Government"; }).length;
  var priv = jobs.filter(function (j) { return j.type === "Private"; }).length;
  var interviews = jobs.filter(function (j) { return ["Shortlisted", "Interview"].indexOf(j.status) !== -1; }).length;
  var offers = jobs.filter(function (j) { return j.status === "Offer"; }).length;
  var applied7 = jobs.filter(function (j) { return j.appliedDate && daysBetween(j.appliedDate, today) >= 0 && daysBetween(j.appliedDate, today) < 7; }).length;
  $("jobsStats").innerHTML =
    "<span class='stat-chip'>📋 Total: " + jobs.length + "</span>" +
    "<span class='stat-chip'>🏛 Govt: " + govt + "</span>" +
    "<span class='stat-chip'>🏢 Private: " + priv + "</span>" +
    "<span class='stat-chip'>⚡ This week: " + applied7 + "</span>" +
    "<span class='stat-chip'>🎤 Interview stage: " + interviews + "</span>" +
    "<span class='stat-chip'>🎉 Offers: " + offers + "</span>";

  var due = jobs.filter(function (j) { return j.followUpDate && j.followUpDate <= today && isOpenJob(j); })
    .sort(function (a, b) { return a.followUpDate < b.followUpDate ? -1 : 1; });
  $("jobFollowupCard").classList.toggle("hidden", !due.length);
  $("jobFollowups").innerHTML = due.map(function (j) {
    var late = daysBetween(j.followUpDate, today);
    return "<div class='day-detail-row'><span>💼</span><span class='dd-name'><strong>" + esc(j.company) + "</strong> — " + esc(j.role) +
      "<br><span class='muted small'>Follow up was " + esc(prettyDate(j.followUpDate)) + (late > 0 ? " (" + late + "d ago)" : " (today)") + "</span></span></div>";
  }).join("");

  if (!jobs.length) {
    $("jobsList").innerHTML = "<div class='card'><p class='muted'>No applications yet. Tap the ＋ below to add your first job — Govt or Private — and FocusFlow will track every step, deadline and follow-up.</p></div>" +
      "<button type='button' class='add-tile' id='jobsAddTile'>＋ &nbsp;Add a job application</button>";
    return;
  }
  var sorted = jobs.slice().sort(function (a, b) {
    return (b.appliedDate || "") < (a.appliedDate || "") ? -1 : 1;
  });
  $("jobsList").innerHTML = sorted.map(function (j) {
    var typeCls = j.type === "Government" ? "badge-govt" : j.type === "Private" ? "badge-private" : "badge-other";
    var stSlug = String(j.status || "").toLowerCase().split(" ")[0];
    var dl = "", dlCls = "";
    if (j.deadline) {
      var left = daysBetween(today, j.deadline);
      dl = " · Deadline " + prettyDate(j.deadline) + (left < 0 ? " (" + Math.abs(left) + "d overdue)" : left === 0 ? " (today!)" : " (" + left + "d left)");
      if (left < 0) dlCls = " overdue-text";
    }
    var fu = j.followUpDate ? " · Follow-up " + prettyDate(j.followUpDate) : "";
    var next = JOB_FLOW[JOB_FLOW.indexOf(j.status) + 1];
    return "<div class='job-card" + (j.deadline && j.deadline < today && isOpenJob(j) ? " overdue" : j.deadline && daysBetween(today, j.deadline) <= 3 && isOpenJob(j) ? " due-soon" : "") + "'>" +
      "<div><strong style='font-size:16px'>" + esc(j.company) + "</strong> <span class='muted'>— " + esc(j.role) + "</span></div>" +
      "<div style='margin-top:6px'><span class='badge " + typeCls + "'>" + esc(j.type || "") + "</span>" +
      "<span class='badge badge-status st-" + esc(stSlug) + "'>" + esc(j.status || "") + "</span></div>" +
      "<div class='job-meta'>Applied " + esc(prettyDate(j.appliedDate)) + "<span class='" + dlCls + "'>" + esc(dl) + "</span>" + esc(fu) + "</div>" +
      (j.notes ? "<div class='job-meta'>" + esc(j.notes) + "</div>" : "") +
      "<div class='row-gap'>" +
        (next ? "<button type='button' class='btn-small-ghost' data-jact='advance' data-id='" + j.id + "'>Next: " + esc(next) + " →</button>" : "") +
        (j.link ? "<a class='btn-small-ghost' style='text-decoration:none' href='" + esc(j.link) + "' target='_blank' rel='noopener'>🔗 Open posting</a>" : "") +
        "<button type='button' class='icon-btn' data-jact='edit' data-id='" + j.id + "'>✏️ Edit</button>" +
        "<button type='button' class='icon-btn danger' data-jact='del' data-id='" + j.id + "'>🗑️</button>" +
      "</div></div>";
  }).join("") + "<button type='button' class='add-tile' id='jobsAddTile'>＋ &nbsp;Add a job application</button>";
}

/* ---------------- social post pack (daily, deterministic by date) ---------------- */
var SOCIAL_TOPICS = [
  { t: "WhatsApp enquiries answered in 60 seconds", hook: "Your shop loses enquiries every night. Here's the 60-second fix 👇", pts: ["Instant auto-reply: greeting + 3 questions (name, need, when)", "Owner gets a WhatsApp alert the second a lead lands", "Day-2 follow-up draft ready to approve"], cta: "Save this for your business 📌" },
  { t: "3 AI tools every local shop should try this week", hook: "3 free AI tools doing the work of a full-time assistant:", pts: ["ChatGPT/Claude: reply drafts in your voice", "Canva AI: a week of posters in 20 minutes", "Ollama on your own laptop: private AI, ₹0 running cost"], cta: "Which one will you try first? Comment below 👇" },
  { t: "Google reviews = free marketing", hook: "Your next 10 customers are reading your reviews right now ⭐", pts: ["Ask every happy customer at the counter (QR code)", "Reply to every review within a day — AI drafts, you approve", "Reply to negative reviews calmly; future readers watch how you handle it"], cta: "Check your Google profile today — reply to 3 reviews" },
  { t: "5 hooks that stop the scroll", hook: "Nobody cares about your product. They care about their problem:", pts: ["“Stop doing X if you want Y”", "“3 mistakes costing your shop enquiries”", "“I replaced 5 hours of weekly work with this…”"], cta: "Save this hook list 📌" },
  { t: "Local SEO: be found 'near me'", hook: "When someone searches 'best near me', Google shows 3 businesses. Be one:", pts: ["Complete Google Business Profile (photos, hours, services)", "Add locality words naturally: Visakhapatnam, Vizag, your area", "Collect reviews with city names in them"], cta: "Check your profile score today" },
  { t: "The ₹500 Meta Ads mistake", hook: "Small budget ads fail for one reason: no follow-up system.", pts: ["Reply speed beats ad quality — answer leads in minutes", "Send the price + booking link in message #1", "Track cost per BOOKED customer, not per click"], cta: "Fix follow-up before raising ad budget" },
  { t: "30 posts from 1 hour of AI batching", hook: "Sunday ritual: 60 minutes → a week of content:", pts: ["List 7 customer questions from your chats", "AI drafts hooks + scripts in your voice", "Approve on Telegram, schedule the week"], cta: "Batch once, post daily" },
  { t: "Never chase payments awkwardly again", hook: "Late payments aren't a courage problem. They're a system problem:", pts: ["Invoice day: thank-you + payment link", "Day 3: polite reminder with UPI link", "Day 7: firm but kind escalation + call time"], cta: "Automate reminders, keep relationships" },
  { t: "The prompt formula marketers actually use", hook: "Weak prompt, weak post. Use this 4-part formula:", pts: ["Context: who + business + goal", "Constraints: length, tone, language", "Format: table/list + example"], cta: "Copy the formula: Context · Constraints · Format · Critique" },
  { t: "Your landing page has 5 seconds", hook: "5 seconds. That's all a visitor gives your page:", pts: ["Headline = outcome + who it's for", "One button: WhatsApp/Call — not five choices", "Proof right under the button (reviews, numbers)"], cta: "Audit your homepage today" },
  { t: "7 days of posting taught me this", hook: "I posted daily for a week. The algorithm rewards consistency, not perfection:", pts: ["Day 1–2: awkward. Day 3–4: faster. Day 7: ideas everywhere", "Remake your best post with a new hook", "Engagement comes from replies, not just posts"], cta: "Start your 7-day streak today" },
  { t: "AI appointment booking for clinics & salons", hook: "No-shows cost your clinic money every single day:", pts: ["Online booking picks a slot without calling", "Reminder tonight + 1 hour before", "One-tap confirm/reschedule keeps the day full"], cta: "Clinics/salons: this fills empty slots" },
  { t: "LinkedIn is your silent sales team", hook: "Post your learning journey. Hiring managers read it daily:", pts: ["Share one lesson + one number, honestly", "Comment thoughtfully on 5 target posts a day", "Consistency beats virality — 3 posts/week, 90 days"], cta: "Post your Day-1 lesson today" },
  { t: "Free-first MarTech stack for ₹0 businesses", hook: "You don't need 40 tools. You need one stack that talks:", pts: ["Forms → Google Sheet → WhatsApp alert (lead flow)", "GA4 + Search Console (measurement, free)", "n8n/Make free tier (automation glue)"], cta: "Build the stack once, it works daily" },
];

function socialTopicFor(dateObj) {
  var start = new Date(dateObj.getFullYear(), 0, 0);
  var doy = Math.floor((dateObj - start) / 86400000); // 1..366
  return SOCIAL_TOPICS[(doy - 1) % SOCIAL_TOPICS.length];
}

function socialTexts(topic) {
  var pts = topic.pts.map(function (p, i) { return (i + 1) + ". " + p; }).join("\n");
  var ptsInline = topic.pts.join(" · ");
  var xText = topic.hook + " " + ptsInline + " " + topic.cta;
  if (xText.length > 275) xText = xText.slice(0, 272).trim() + "…";
  return {
    instagram: topic.hook + "\n\n" + pts + "\n\n" + topic.cta + "\n\n#AIDigitalMarketing #AITools #SmallBusiness #DigitalMarketingIndia #MarTech #Vizag",
    linkedin: topic.hook + "\n\n" + pts + "\n\nLesson: small consistent systems beat occasional big efforts.\n\n" + topic.cta + "\n\n#DigitalMarketing #AI #MarTech",
    facebook: topic.hook + "\n\n" + pts + "\n\n" + topic.cta + " Comment below 👇",
    x: xText,
  };
}

function renderSocialPack() {
  var topic = socialTopicFor(new Date());
  var texts = socialTexts(topic);
  $("socialTopic").textContent = "📌 " + topic.t;
  $("socialPackDate").textContent = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  var order = [["instagram", "📸 Instagram"], ["linkedin", "💼 LinkedIn"], ["facebook", "👥 Facebook"], ["x", "🐦 X (Twitter)"]];
  $("socialPackBody").innerHTML = order.map(function (pair) {
    var key = pair[0];
    return '<div class="pack-platform"><div class="pack-head"><strong>' + pair[1] + '</strong>' +
      '<button type="button" class="copy-btn" data-copy="' + key + '">Copy</button></div>' +
      '<p class="pack-text">' + esc(texts[key]) + "</p></div>";
  }).join("");
  $("socialPackCard")._texts = texts;
}

/* ---------------- AI mentor ---------------- */
function mentorSummary() {
  var key = todayKey();
  var p = dayProgress(key);
  var remaining = activeHabits().filter(function (h) { return !isDone(h, key); })
    .map(function (h) { return (h.icon || "") + " " + h.name + (h.tiny ? " (tiny: " + h.tiny + ")" : ""); });
  var dueJobs = (state.jobs || []).filter(function (j) { return j.followUpDate && j.followUpDate <= key && isOpenJob(j); })
    .map(function (j) { return j.company + " — " + j.role; });
  var streaks = activeHabits().map(function (h) { return { n: h.name, s: streakFor(h) }; })
    .filter(function (x) { return x.s >= 2; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3)
    .map(function (x) { return x.n + " 🔥" + x.s; });
  return {
    p: p, remaining: remaining, dueJobs: dueJobs, streaks: streaks,
    text: "Name: " + (state.settings.name || "friend") +
      " | Goal: " + (state.settings.careerGoal || state.settings.name || "") +
      " | Today progress: " + p.pct + "% (" + p.done + "/" + p.total + ")" +
      " | Remaining: " + (remaining.join("; ") || "none — all done!") +
      " | Job follow-ups due: " + (dueJobs.join("; ") || "none") +
      " | Top streaks: " + (streaks.join(", ") || "none yet"),
  };
}

function mentorFallback(kind, userText) {
  var ctx = mentorSummary();
  var first = ctx.remaining[0] || null;
  if (kind === "plan") {
    var lines = ["Here's your gentle plan for the rest of today 🎯", ""];
    lines.push("Progress so far: " + ctx.p.pct + "% (" + ctx.p.done + "/" + ctx.p.total + " habits) — every tick counts, including tiny versions.");
    if (first) lines.push("\nNext up: " + first + "\n→ Start with just the tiny version. 2 minutes beats 0 minutes, always.");
    if (ctx.dueJobs.length) lines.push("\n💼 Job follow-ups waiting: " + ctx.dueJobs.join(", ") + "\n→ One message each, copy-paste style. No calls needed.");
    lines.push("\nThen: 25-min body-doubling block for your #1 career task. Timer on, phone DND, I'm here with you.");
    return lines.join("\n");
  }
  if (kind === "unstuck") {
    var focus = first || "your next task";
    return "Okay, let's shrink it until it's impossible to refuse 🧩\n\n1. Open the app/material for: " + focus + "\n2. Set a 2-minute timer — only the tiny version. Stop allowed after 2 min.\n3. Tell me one word when done — I'll count it as a win.\n\nWhich habit/task feels heaviest right now? Type its name and I'll break down exactly that one.";
  }
  if (kind === "post") {
    var topic = socialTopicFor(new Date());
    return "Today's post idea 📣\n\nTopic: " + topic.t + "\nHook: " + topic.hook + "\n\nYour ready-to-post pack is on the Today tab (Copy buttons per platform) and was sent to Telegram at 6:30 PM today.\nTiny step: copy the LinkedIn version first — professional you, one tap.";
  }
  if (kind === "health") {
    var left = ctx.remaining.filter(function (r) { return /water|exercise|walk|sleep|wind|prayer|sunlight/i.test(r); });
    if (!left.length) return "Health check 💪 All of today's health habits are done — genuinely well done. Hydrate, stretch 1 minute, and rest without guilt.";
    return "Health reset 💪 Still open today:\n" + left.map(function (r) { return "• " + r; }).join("\n") + "\n\nPick ONE tiny version now (water sip / 5 squats / step outside for sunlight). Tiny counts fully here.";
  }
  var low = (userText || "").toLowerCase();
  var mood = /overwhelm|stress|anxious|anxious|tired|sad|stuck|lost/.test(low) ? "I hear you — overwhelm usually means the step is too big, not that you're incapable. " : "";
  return mood + "Let's take the smallest possible next step together.\n\n" +
    (first ? "Suggested now: " + first + " — just the tiny version, 2 minutes." : "Everything scheduled is done today 🎉 Take a real break — you've earned it.") +
    "\n\nTell me one word for how you feel (stuck / tired / okay) and I'll adjust the plan with you.";
}

function renderMentorChat() {
  var box = $("mentorChat");
  var msgs = (state.mentorChat || []).slice(-30);
  if (!msgs.length) {
    box.innerHTML = '<div class="msg assistant">Hi, I\'m your FocusFlow Mentor 🤖 I can see today\'s progress, streaks and job follow-ups. Tap a button below or type how you feel — I\'ll give you ONE tiny next step.</div>';
    return;
  }
  box.innerHTML = msgs.map(function (m) {
    return '<div class="msg ' + (m.role === "user" ? "user" : "assistant") + '">' + esc(m.text) + "</div>";
  }).join("");
  box.scrollTop = box.scrollHeight;
}

function addMentorMsg(role, text) {
  state.mentorChat = state.mentorChat || [];
  state.mentorChat.push({ role: role, text: text, at: new Date().toISOString() });
  state.mentorChat = state.mentorChat.slice(-40);
  save();
  renderMentorChat();
}

async function askGemini(question) {
  var ctx = mentorSummary();
  var prompt = "You are FocusFlow Mentor, a warm ADHD-aware coach for a digital marketer in India (2-3 years experience, goal: AI Digital Marketing & MarTech career, daily social posts + job applications, health first: prayers, exercise, sleep). " +
    "Rules: short reply (max 120 words), ONE tiny next step (2-25 min), no medical advice, no shame, specific to context.\nContext: " + ctx.text +
    "\nUser: " + question + "\nReply now:";
  // 1) Server-held key (Render env GEMINI_API_KEY via /api/mentor) — preferred, key never in browser code
  try {
    var sr = await fetch("/api/mentor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: prompt }),
    });
    if (sr.ok) {
      var sd = await sr.json();
      if (sd && sd.text) return sd.text;
    }
  } catch (e) { /* fall through to personal key */ }
  // 2) Personal key saved in this app's settings (direct Gemini call)
  var key = (state.settings.geminiKey || "").trim();
  if (!key) return null;
  var res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(key), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 400 } }),
  });
  if (!res.ok) throw new Error("Gemini HTTP " + res.status);
  var data = await res.json();
  var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  var text = parts.map(function (p) { return p.text || ""; }).join("").trim();
  return text || null;
}

async function askMentor(kind, userText) {
  var label = userText || { plan: "📋 Plan my day", unstuck: "🧩 I'm stuck — break it down", post: "📣 Post idea help", health: "💪 Health reset" }[kind] || "Ask mentor";
  addMentorMsg("user", label);
  var btn = $("mentorSendBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Thinking…"; }
  var reply = null;
  try {
    reply = await askGemini(label);
  } catch (e) {
    reply = null;
  }
  if (!reply) reply = mentorFallback(kind, label);
  if (btn) { btn.disabled = false; btn.textContent = "Ask"; }
  addMentorMsg("assistant", reply);
}

/* ---------------- views ---------------- */
function showView(name) {
  ["today", "habits", "jobs", "focus", "mentor", "stats"].forEach(function (v) {
    $("view-" + v).classList.toggle("hidden", v !== name);
  });
  document.querySelectorAll(".nav-btn").forEach(function (b) {
    b.classList.toggle("active", b.getAttribute("data-view") === name);
  });
  if (name === "stats") renderStats();
  if (name === "today") renderToday();
  if (name === "habits") renderManage();
  if (name === "jobs") renderJobs();
  if (name === "mentor") renderMentorChat();
  window.scrollTo({ top: 0 });
}

/* ---------------- habit form ---------------- */
var formTimes = [];
function renderTimeChips() {
  $("habitTimesChips").innerHTML = formTimes.length
    ? formTimes.map(function (t) {
        return "<span class='chip'>" + esc(t) + "<button type='button' data-t='" + t + "' aria-label='Remove time'>×</button></span>";
      }).join("")
    : "<span class='muted small'>No alarm yet — add at least one time above.</span>";
}
function resetForm() {
  $("habitForm").reset();
  $("habitId").value = ""; $("habitTarget").value = "1";
  formTimes = []; renderTimeChips();
  $("cancelEditBtn").classList.add("hidden");
}

/* ---------------- alarms ---------------- */
var activeAlarm = null; // {habitId, time, label}
function fireAlarm(opts) {
  activeAlarm = opts;
  var h = opts.habitId ? habitById(opts.habitId) : null;
  $("alarmIcon").textContent = h ? (h.icon || "⏰") : "🎉";
  $("alarmTitle").textContent = opts.title || "Time!";
  $("alarmBody").textContent = opts.body || (h ? h.name : "");
  $("alarmTiny").textContent = h && h.tiny ? "Tiny version: " + h.tiny : (opts.tiny || "");
  $("alarmDoneBtn").textContent = h && (h.target || 1) > 1 ? "✅ +1 (" + getCount(h.id, todayKey()) + "/" + h.target + " done)" : "✅ Done";
  $("alarmTinyBtn").style.display = (h && h.tiny) || opts.tiny ? "" : "none";
  $("alarmOverlay").classList.remove("hidden");
  playAlarmSound();
  vibrate();
  notify(opts.title || "FocusFlow alarm", opts.body || (h ? h.name : ""));
  if (navigator.vibrate) setTimeout(vibrate, 1800);
}

function closeAlarm() {
  $("alarmOverlay").classList.add("hidden");
  activeAlarm = null;
}

function alarmDone() {
  if (!activeAlarm) return closeAlarm();
  if (activeAlarm.jobId) {
    var job = (state.jobs || []).filter(function (j) { return j.id === activeAlarm.jobId; })[0];
    toast("Follow-up logged ✓ " + (job ? job.company : ""));
    closeAlarm();
    return;
  }
  var key = todayKey();
  if (activeAlarm.habitId) {
    var h = habitById(activeAlarm.habitId);
    if (h) {
      var inc = (h.target || 1) > 1 ? 1 : h.target;
      setCount(h.id, key, clampCount(h, getCount(h.id, key) + inc));
      save(); renderToday(); renderStats();
      if (isDone(h, key)) { confetti(); toast("Done ✓ " + h.name); }
      else toast("+" + inc + " logged — " + getCount(h.id, key) + "/" + h.target);
    }
  }
  closeAlarm();
}
function alarmTiny() {
  if (!activeAlarm) return closeAlarm();
  if (activeAlarm.jobId) {
    var job = (state.jobs || []).filter(function (j) { return j.id === activeAlarm.jobId; })[0];
    if (job && job.link) window.open(job.link, "_blank");
    toast(job ? "Opening: " + job.company + " — " + job.role : "");
    closeAlarm();
    return;
  }
  if (!activeAlarm.habitId) return closeAlarm();
  var h = habitById(activeAlarm.habitId);
  if (h) {
    setCount(h.id, todayKey(), h.target);
    save(); renderToday(); confetti();
    toast("Tiny version counts ✓");
  }
  closeAlarm();
}
function alarmSnooze() {
  if (!activeAlarm) return closeAlarm();
  var k = activeAlarm.snoozeKey ||
    (activeAlarm.habitId && activeAlarm.time ? todayKey() + "|" + activeAlarm.habitId + "|" + activeAlarm.time : null);
  if (k) {
    state.snoozes[k] = Date.now() + 5 * 60 * 1000;
    save();
    toast("Snoozed 5 minutes 😴");
  }
  closeAlarm();
}

async function ringPhoneIn10() {
  ensureAudio();
  var plugin = nativePlugin();
  if (plugin && plugin.schedule) {
    try {
      var perm = await plugin.checkPermissions();
      if (!perm || perm.display !== "granted") await plugin.requestPermissions();
      if (plugin.createChannel) {
        try { await plugin.createChannel({ id: "habits", name: "Habit alarms", description: "FocusFlow habit, prayer and job alarms", importance: 5, visibility: 1 }); } catch (e) {}
      }
      await plugin.schedule({
        notifications: [{
          id: hashId("ringtest" + Date.now()),
          title: "⏰ FocusFlow phone ring test",
          body: "Your direct phone alarm works — habit & prayer alarms will ring like this.",
          channelId: "habits",
          schedule: { at: new Date(Date.now() + 10000), allowWhileIdle: true },
        }],
      });
      toast("📱 Your phone will ring in 10 seconds (native alarm)");
      return;
    } catch (e) { /* fall through to in-app alarm */ }
  }
  toast("Ringing in 10 seconds… keep FocusFlow open (install the APK + Allow notifications for background ringing)");
  setTimeout(function () {
    fireAlarm({ habitId: null, title: "⏰ Phone ring test", body: "FocusFlow alarm test — in-app alarm works!", tiny: "In the Android app this also rings via native notifications when closed." });
  }, 10000);
}

function checkAlarms() {
  var now = new Date(), key = todayKey(now);
  var hhmm = pad2(now.getHours()) + ":" + pad2(now.getMinutes());

  // snoozes coming due
  Object.keys(state.snoozes).forEach(function (k) {
    if (state.snoozes[k] <= Date.now()) {
      delete state.snoozes[k]; save();
      var parts = k.split("|");
      var h = habitById(parts[1]);
      if (parts[0] === "job") {
        var job = (state.jobs || []).filter(function (j) { return j.id === parts[1]; })[0];
        if (job) fireAlarm({ jobId: job.id, snoozeKey: k, title: "⏰ Follow-up reminder", body: job.company + " — " + job.role, tiny: job.notes || "" });
      } else {
        var h = habitById(parts[1]);
        if (h && !isDone(h, key)) fireAlarm({ habitId: h.id, time: parts[2], snoozeKey: k, title: "Snoozed alarm ⏰", body: h.name });
      }
    }
  });
  if (activeAlarm) return;

  activeHabits().forEach(function (h) {
    if (activeAlarm || isDone(h, key)) return;
    (h.times || []).forEach(function (t) {
      if (t !== hhmm) return;
      var fk = key + "|" + h.id + "|" + t;
      if (state.fired[fk]) return;
      if ((h.target || 1) > 1 && getCount(h.id, key) >= h.target) return;
      state.fired[fk] = Date.now(); save();
      fireAlarm({ habitId: h.id, time: t, title: "⏰ " + t, body: h.name });
    });
  });

  // job follow-ups due today
  if (!activeAlarm) {
    (state.jobs || []).forEach(function (j) {
      if (activeAlarm || !j.followUpDate || j.followUpDate > key || !isOpenJob(j)) return;
      var fk2 = "job|" + j.id + "|" + j.followUpDate;
      if (state.fired[fk2]) return;
      state.fired[fk2] = Date.now(); save();
      fireAlarm({
        jobId: j.id, snoozeKey: fk2,
        title: "💼 Follow up today", body: j.company + " — " + j.role,
        tiny: j.notes || (j.link ? "Tap tiny version to open the posting" : ""),
      });
    });
  }
}

/* ---------------- body doubling ---------------- */
var PARTNER_MESSAGES = [
  "I'm here with you. Let's begin gently.",
  "Small step, right now. I'm not going anywhere.",
  "Notice your breath. Then just the next tiny action.",
  "You're doing it. Stay with me for this bit.",
  "Distracted? Normal. Come back — I'll be here.",
  "Almost there. One more small push together.",
];
var heartbeatTimer = null;

function myDisplayName() {
  return (state.settings.name || "").trim() || "Me";
}
function partnerLabel() {
  var s = state.session;
  if (!s) return "Partner";
  return s.partnerName || state.settings.partnerName || "Virtual buddy";
}
function sessionLeftMs(s) {
  return Math.max(0, new Date(s.endsAt).getTime() - Date.now());
}
function fmtClock(ms) {
  var sec = Math.ceil(ms / 1000);
  return pad2(Math.floor(sec / 60)) + ":" + pad2(sec % 60);
}

function renderSession() {
  var s = state.session;
  $("sessionSetupCard").classList.toggle("hidden", !!s);
  $("sessionActiveCard").classList.toggle("hidden", !s);
  if (!s) return;
  $("sessionIntentionLabel").textContent = "🎯 " + s.intention;
  $("sessionPartnerLabel").textContent = partnerLabel();
  $("partnerAvatar").textContent = s.partnerName ? "👤" : "🧑‍💻";
  $("sessionCodeLabel").textContent = s.code ? "code " + s.code : "";
  $("sessionCheckins").textContent = s.checkins || 0;
  var elapsedMin = Math.floor((Date.now() - new Date(s.startedAt).getTime()) / 60000);
  var idx = Math.min(PARTNER_MESSAGES.length - 1, Math.floor(elapsedMin / 2) + (s.checkins ? 1 : 0));
  $("partnerMessage").textContent = PARTNER_MESSAGES[idx % PARTNER_MESSAGES.length];
  var names = (s.participants || []).map(function (p) { return p.name; }).filter(Boolean);
  $("participantsLabel").textContent = names.length > 1 ? "In session: " + names.join(", ") : "";
  tickSession();
}

function tickSession() {
  var s = state.session;
  if (!s) return;
  var left = sessionLeftMs(s);
  $("sessionClock").textContent = fmtClock(left);
  var total = Math.max(1, new Date(s.endsAt).getTime() - new Date(s.startedAt).getTime());
  var frac = 1 - left / total;
  $("ringFg").style.strokeDashoffset = String(326.7 * frac);
  if (left <= 0) {
    var intention = s.intention;
    endSession(true);
    fireAlarm({ habitId: null, title: "Session complete 🎉", body: "You finished: " + intention, tiny: "Well done — take a real break now." });
  }
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(function () {
    var s = state.session;
    if (!s || !s.serverId) return;
    fetch("/api/sessions/" + s.serverId + "/heartbeat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: myDisplayName() }),
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (fresh) {
        if (fresh && state.session) {
          state.session.participants = fresh.participants;
          renderSession();
        }
      }).catch(function () {});
  }, 20000);
}
function stopHeartbeat() { if (heartbeatTimer) clearInterval(heartbeatTimer); heartbeatTimer = null; }

function startSessionLocal(intention, minutes, partnerName, serverSession) {
  var now = Date.now();
  state.session = {
    id: (serverSession && serverSession.id) || uid("session"),
    serverId: serverSession ? serverSession.id : null,
    code: serverSession ? serverSession.code : Math.random().toString(16).slice(2, 8).toUpperCase(),
    intention: intention || "Focus session",
    partnerName: partnerName || "",
    durationMin: minutes,
    startedAt: new Date(serverSession ? new Date(serverSession.startedAt).getTime() : now).toISOString(),
    endsAt: new Date((serverSession ? new Date(serverSession.startedAt).getTime() : now) + minutes * 60000).toISOString(),
    checkins: serverSession ? (serverSession.checkins || 0) : 0,
    participants: (serverSession && serverSession.participants) || [{ name: myDisplayName() }],
  };
  save();
  ensureAudio();
  renderSession();
  startHeartbeat();
  toast("Session started 🤝 I'm here with you");
}

function endSession(silent) {
  var s = state.session;
  if (s && s.serverId) {
    fetch("/api/sessions/" + s.serverId + "/end", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    }).catch(function () {});
  }
  state.session = null;
  save(); stopHeartbeat();
  renderSession();
  if (!silent) toast("Session ended. You showed up — that counts ✓");
}

/* ---------------- partner view (external monitoring) ---------------- */
function renderPartner(remote) {
  var key = todayKey();
  var hs = (remote.habits || []).filter(function (h) { return h.active !== false; });
  function cnt(id) { var d = (remote.checkins || {})[id]; return d && typeof d[key] === "number" ? d[key] : 0; }
  var done = 0, got = 0, want = 0;
  hs.forEach(function (h) {
    var t = Math.max(1, h.target || 1);
    want += t; got += Math.min(cnt(h.id), t);
    if (cnt(h.id) >= t) done++;
  });
  var pct = want ? Math.round(got / want * 100) : 0;
  var name = (remote.settings && remote.settings.name) || "Your partner";
  $("partnerGreeting").textContent = name + "'s today — " + prettyDay(new Date());
  $("partnerPct").textContent = pct + "%";
  $("partnerProgressBar").style.width = pct + "%";
  $("partnerList").innerHTML = hs.length
    ? hs.map(function (h) { return habitRowHTML(h, key, { readonly: true }); }).join("")
    : "<p class='muted'>No habits set up yet.</p>";
  $("partnerNote").textContent = "Updated from the app server at " +
    new Date(remote.updatedAt || Date.now()).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) +
    ". Done: " + done + "/" + hs.length + ". A kind word goes a long way 💜";
}

/* ---------------- native Android notifications (Capacitor APK) ---------------- */
function nativePlugin() {
  try {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) {
      return window.Capacitor.Plugins.LocalNotifications;
    }
  } catch (e) {}
  return null;
}
function hashId(s) {
  var h = 0;
  for (var i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) | 0;
  return Math.abs(h % 2000000000) + 1;
}
async function scheduleNativeReminders() {
  var plugin = nativePlugin();
  if (!plugin || !plugin.schedule) return;
  try {
    var perm = await plugin.checkPermissions();
    if (!perm || perm.display !== "granted") return;
    if (state.nativeIds && state.nativeIds.length && plugin.cancel) {
      try { await plugin.cancel({ notifications: state.nativeIds.map(function (id) { return { id: id }; }) }); } catch (e) {}
    }
    if (plugin.createChannel) {
      try { await plugin.createChannel({ id: "habits", name: "Habit alarms", description: "FocusFlow habit, prayer and job alarms", importance: 5, visibility: 1 }); } catch (e) {}
    }
    var notes = [], ids = [], now = Date.now();
    for (var d = 0; d < 7; d++) {
      var dateObj = new Date(); dateObj.setDate(dateObj.getDate() + d);
      var dk = todayKey(dateObj);
      activeHabits().forEach(function (h) {
        (h.times || []).forEach(function (t) {
          var at = new Date(dk + "T" + t + ":00");
          if (at.getTime() <= now + 60000) return;
          if (d === 0 && isDone(h, dk)) return;
          var sid = hashId(dk + "|" + h.id + "|" + t);
          ids.push(sid);
          notes.push({
            id: sid, title: (h.icon || "⏰") + " " + h.name,
            body: h.tiny ? "Tiny version: " + h.tiny : "Time — open FocusFlow to check it off",
            channelId: "habits", schedule: { at: at, allowWhileIdle: true },
          });
        });
      });
      (state.jobs || []).forEach(function (j) {
        if (j.followUpDate !== dk || !isOpenJob(j)) return;
        var at2 = new Date(dk + "T09:00:00");
        if (at2.getTime() <= now + 60000) return;
        var sid2 = hashId("job|" + j.id + "|" + dk);
        ids.push(sid2);
        notes.push({ id: sid2, title: "💼 Follow up: " + j.company, body: j.role, channelId: "habits", schedule: { at: at2, allowWhileIdle: true } });
      });
    }
    if (notes.length) await plugin.schedule({ notifications: notes });
    state.nativeIds = ids;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  } catch (e) { /* plugin unavailable — web alarms still work */ }
}

/* ---------------- Google Drive backup (GIS + Drive API, appDataFolder) ---------------- */
var driveAccessToken = null, gisLoading = null, lastDriveAuto = 0;
function setDriveStatus(msg) { var el = $("driveStatus"); if (el) el.textContent = msg; }
function backupString() {
  return JSON.stringify({
    app: "FocusFlow", version: 2, exportedAt: new Date().toISOString(),
    state: { habits: state.habits, checkins: state.checkins, settings: state.settings, jobs: state.jobs || [] },
  }, null, 2);
}
function scheduleDriveAuto() {
  if (!driveAccessToken || !state.settings.driveAuto) return;
  var now = Date.now();
  if (now - lastDriveAuto < 15000) return;
  lastDriveAuto = now;
  driveBackupNow(false);
}
function loadGis() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (gisLoading) return gisLoading;
  gisLoading = new Promise(function (resolve, reject) {
    var s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = resolve; s.onerror = function () { reject(new Error("Google library failed to load")); };
    document.head.appendChild(s);
  });
  return gisLoading;
}
async function driveSignIn() {
  var clientId = ($("googleClientIdInput").value || "").trim();
  if (!clientId) {
    toast("Paste your free Google Client ID first (see help below)");
    setDriveStatus("⚠ Client ID needed — open “How to get a free Client ID” below (5 min, one time).");
    return;
  }
  state.settings.googleClientId = clientId; save();
  try {
    await loadGis();
    var client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "https://www.googleapis.com/auth/drive.appdata",
      callback: function (resp) {
        if (resp && resp.access_token) {
          driveAccessToken = resp.access_token;
          setDriveStatus("Signed in ✓ Backup / Restore are ready. " + (state.settings.driveAuto ? "Auto-backup ON." : "Turn on auto-backup below if you like."));
          toast("Google Drive connected ✓");
          if (state.settings.driveAuto) driveBackupNow(false);
        } else {
          setDriveStatus("Sign-in cancelled or failed — try again, and check the Client ID + authorized origin in Google Cloud.");
        }
      },
    });
    client.requestAccessToken({ prompt: "" });
  } catch (e) {
    setDriveStatus("Could not start Google sign-in: " + e.message);
  }
}
async function findDriveBackup() {
  var q = encodeURIComponent("name='focusflow-backup.json' and trashed=false and 'appDataFolder' in parents");
  var r = await fetch("https://www.googleapis.com/drive/v3/files?q=" + q + "&fields=files(id,modifiedTime)", {
    headers: { Authorization: "Bearer " + driveAccessToken },
  });
  if (!r.ok) throw new Error("Drive search failed (" + r.status + ")");
  var d = await r.json();
  return d.files && d.files[0] ? d.files[0] : null;
}
async function driveBackupNow(manual) {
  if (!driveAccessToken) {
    if (manual) { toast("Sign in with Google first"); setDriveStatus("⚠ Not signed in — tap “Sign in with Google”."); }
    return false;
  }
  try {
    setDriveStatus("Backing up to Google Drive…");
    var content = backupString();
    var existing = await findDriveBackup();
    var res;
    if (existing) {
      res = await fetch("https://www.googleapis.com/upload/drive/v3/files/" + existing.id + "?uploadType=media", {
        method: "PATCH",
        headers: { Authorization: "Bearer " + driveAccessToken, "Content-Type": "application/json" },
        body: content,
      });
    } else {
      var boundary = "focusflow-boundary";
      var meta = JSON.stringify({ name: "focusflow-backup.json", parents: ["appDataFolder"] });
      var body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta +
        "\r\n--" + boundary + "\r\nContent-Type: application/json\r\n\r\n" + content + "\r\n--" + boundary + "--";
      res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
        method: "POST",
        headers: { Authorization: "Bearer " + driveAccessToken, "Content-Type": "multipart/related; boundary=" + boundary },
        body: body,
      });
    }
    if (!res.ok) throw new Error("Upload failed (" + res.status + ")");
    setDriveStatus("Backed up to Google Drive ✓ " + new Date().toLocaleTimeString("en-IN"));
    if (manual) toast("Backed up to Google Drive ✓");
    return true;
  } catch (e) {
    setDriveStatus("Backup failed: " + e.message);
    if (manual) toast("Drive backup failed — see the status text");
    return false;
  }
}
async function driveRestoreNow() {
  if (!driveAccessToken) { toast("Sign in with Google first"); return; }
  try {
    var f = await findDriveBackup();
    if (!f) { toast("No backup file found in Drive yet — tap Backup now first"); return; }
    var r = await fetch("https://www.googleapis.com/drive/v3/files/" + f.id + "?alt=media", {
      headers: { Authorization: "Bearer " + driveAccessToken },
    });
    if (!r.ok) throw new Error("Download failed (" + r.status + ")");
    applyBackupObject(await r.json());
  } catch (e) {
    setDriveStatus("Restore failed: " + e.message);
  }
}
function applyBackupObject(data) {
  var incoming = (data && data.state) || data;
  if (!incoming || !Array.isArray(incoming.habits)) { toast("This file is not a FocusFlow backup"); return; }
  if (!confirm("Restore this backup? Current habits, check-ins and jobs in this app will be replaced.")) return;
  state.habits = incoming.habits;
  state.checkins = incoming.checkins || {};
  state.jobs = incoming.jobs || [];
  state.settings = Object.assign(state.settings, incoming.settings || {});
  state.fired = {}; state.snoozes = {}; state.session = null; state.prayersV2 = true;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  location.reload();
}
function exportBackupFile() {
  var blob = new Blob([backupString()], { type: "application/json" });
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url; a.download = "focusflow-backup-" + todayKey() + ".json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  toast("Backup file downloaded 📥 Keep it in Google Drive");
}

/* ---------------- init ---------------- */
function initPartnerMode() {
  $("partnerView").classList.remove("hidden");
  $("mainApp").classList.add("hidden");
  document.querySelector(".bottom-nav") && document.querySelector(".bottom-nav").remove();
  function loadPartner() {
    return fetch("/api/state")
      .then(function (r) { if (!r.ok) throw new Error("bad"); return r.json(); })
      .then(renderPartner)
      .catch(function () {
        $("partnerNote").textContent = "⚠️ Could not reach the FocusFlow server. This link works while the app server is online (Mac on / deployed server). Retrying…";
      });
  }
  loadPartner();
  setInterval(loadPartner, 30000);
}

function init() {
  var params = new URLSearchParams(location.search);
  if (params.get("view") === "partner") { initPartnerMode(); return; }

  // settings fields
  $("myNameInput").value = state.settings.name || "";
  $("partnerNameInput").value = state.settings.partnerName || "";
  $("partnerPhoneInput").value = state.settings.partnerPhone || "";
  $("soundToggle").checked = state.settings.sound !== false;
  $("vibrationToggle").checked = state.settings.vibration !== false;
  $("geminiKeyInput").value = state.settings.geminiKey || "";
  $("careerGoalInput").value = state.settings.careerGoal || "";
  $("aiStatus").textContent = state.settings.geminiKey ? "Gemini key saved on this device ✓ Mentor will use live AI (falls back offline if needed)." : "Using built-in offline mentor. Add a free Gemini key for full AI chat.";
  $("partnerLinkHint").textContent = "Link: " + location.origin + location.pathname + "?view=partner";
  updateNotifStatus();

  renderToday(); renderManage(); renderStats(); renderTimeChips(); renderSession();
  pullRemote().then(function () { renderToday(); renderManage(); renderStats(); });

  // nav
  document.querySelectorAll(".nav-btn").forEach(function (btn) {
    btn.addEventListener("click", function () { ensureAudio(); showView(btn.getAttribute("data-view")); });
  });

  // today interactions (delegation)
  $("todayList").addEventListener("click", function (ev) {
    if (ev.target.closest("#todayAddTile")) {
      showView("habits"); resetForm(); $("habitName").focus();
      return;
    }
    var btn = ev.target.closest("button[data-act]");
    if (!btn) return;
    var h = habitById(btn.getAttribute("data-id"));
    if (!h) return;
    var key = todayKey(), act = btn.getAttribute("data-act");
    if (act === "toggle") {
      if (isDone(h, key)) setCount(h.id, key, 0);
      else { setCount(h.id, key, h.target); confetti(); celebrateStreak(h); }
    } else if (act === "inc") {
      setCount(h.id, key, clampCount(h, getCount(h.id, key) + 1));
      if (isDone(h, key)) { confetti(); celebrateStreak(h); }
    } else if (act === "dec") {
      setCount(h.id, key, clampCount(h, getCount(h.id, key) - 1));
    }
    save(); renderToday(); renderStats();
  });

  $("quickAddBtn").addEventListener("click", function () {
    showView("habits"); resetForm(); $("habitName").focus();
  });

  // habit form
  $("addTimeBtn").addEventListener("click", function () {
    var v = $("habitTimeInput").value;
    if (v && formTimes.indexOf(v) === -1) { formTimes.push(v); formTimes.sort(); renderTimeChips(); }
    $("habitTimeInput").value = "";
  });
  $("habitTimesChips").addEventListener("click", function (ev) {
    var b = ev.target.closest("button[data-t]");
    if (!b) return;
    formTimes = formTimes.filter(function (t) { return t !== b.getAttribute("data-t"); });
    renderTimeChips();
  });
  $("cancelEditBtn").addEventListener("click", function () { resetForm(); });

  $("habitForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var id = $("habitId").value;
    var data = {
      icon: $("habitIcon").value.trim() || "✅",
      name: $("habitName").value.trim(),
      category: $("habitCategory").value,
      target: Math.max(1, parseInt($("habitTarget").value, 10) || 1),
      unit: $("habitUnit").value.trim(),
      tiny: $("habitTiny").value.trim(),
      times: formTimes.slice(),
    };
    if (!data.name) return;
    if (id) {
      var h = habitById(id);
      if (h) Object.assign(h, data);
      toast("Habit updated ✓");
    } else {
      state.habits.push(Object.assign({ id: uid("habit"), active: true }, data));
      toast("Habit added ✓");
    }
    save(); resetForm(); renderManage(); renderToday();
  });

  $("manageList").addEventListener("click", function (ev) {
    if (ev.target.closest("#manageAddTile")) {
      resetForm();
      $("habitForm").scrollIntoView({ behavior: "smooth" });
      setTimeout(function () { $("habitName").focus(); }, 350);
      return;
    }
    var btn = ev.target.closest("button[data-mact]");
    if (!btn) return;
    var h = habitById(btn.getAttribute("data-id"));
    if (!h) return;
    var act = btn.getAttribute("data-mact");
    if (act === "del") {
      if (!confirm("Delete habit “" + h.name + "”? Its history will be removed too.")) return;
      state.habits = state.habits.filter(function (x) { return x.id !== h.id; });
      delete state.checkins[h.id];
      toast("Deleted");
    } else if (act === "pause") {
      h.active = h.active === false ? true : false;
      toast(h.active ? "Resumed ▶️" : "Paused ⏸️ (rest is allowed)");
    } else if (act === "edit") {
      $("habitId").value = h.id;
      $("habitIcon").value = h.icon || ""; $("habitName").value = h.name || "";
      $("habitCategory").value = h.category || "Other"; $("habitTarget").value = h.target || 1;
      $("habitUnit").value = h.unit || ""; $("habitTiny").value = h.tiny || "";
      formTimes = (h.times || []).slice(); renderTimeChips();
      $("cancelEditBtn").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    save(); renderManage(); renderToday();
  });

  // body doubling
  $("startSessionBtn").addEventListener("click", function () {
    ensureAudio();
    var intention = $("sessionIntention").value.trim() || "Focus session";
    var minutes = parseInt($("sessionDuration").value, 10) || 25;
    var partner = $("sessionPartner").value.trim() || state.settings.partnerName || "";
    startSessionLocal(intention, minutes, partner, null);
    fetch("/api/sessions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intention: intention, durationMin: minutes, partnerName: myDisplayName() }),
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (srv) {
        if (srv && state.session) {
          state.session.serverId = srv.id; state.session.code = srv.code;
          save(); renderSession();
          toast("Partner can join with code " + srv.code + " 🤝");
        }
      }).catch(function () { /* solo virtual buddy still works */ });
  });

  $("joinSessionBtn").addEventListener("click", function () {
    var code = $("joinCodeInput").value.trim().toUpperCase();
    var name = $("joinNameInput").value.trim() || myDisplayName();
    if (!code) { toast("Enter a session code first"); return; }
    fetch("/api/sessions")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var s = (data.sessions || []).filter(function (x) { return x.code === code; })[0];
        if (!s) { toast("Session not found — check the code, or start your own solo session"); return null; }
        return fetch("/api/sessions/" + s.id + "/join", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name }),
        }).then(function (r) { return r.json(); });
      })
      .then(function (srv) {
        if (!srv) return;
        startSessionLocal(srv.intention, srv.durationMin, name, srv);
        state.settings.name = state.settings.name || name; save();
      })
      .catch(function () { toast("Could not reach the server — start a solo session instead"); });
  });

  $("checkInBtn").addEventListener("click", function () {
    var s = state.session; if (!s) return;
    s.checkins = (s.checkins || 0) + 1;
    save(); renderSession();
    toast("I'm here ✓ — check-in " + s.checkins + " sent");
    if (s.serverId) {
      fetch("/api/sessions/" + s.serverId + "/heartbeat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: myDisplayName(), checkingIn: true }),
      }).catch(function () {});
    }
  });
  $("endSessionBtn").addEventListener("click", function () { endSession(false); });

  // accountability partner
  function savePartner() {
    state.settings.partnerName = $("partnerNameInput").value.trim();
    state.settings.partnerPhone = $("partnerPhoneInput").value.trim();
    save();
  }
  $("partnerNameInput").addEventListener("input", savePartner);
  $("partnerPhoneInput").addEventListener("input", savePartner);

  function partnerLink() { return location.origin + location.pathname + "?view=partner"; }
  $("copyPartnerLinkBtn").addEventListener("click", function () {
    copyText(partnerLink(), "Progress link copied 🔗 Send it to your partner");
  });
  $("whatsappPartnerBtn").addEventListener("click", function () {
    savePartner();
    var phone = (state.settings.partnerPhone || "").replace(/[^\d]/g, "");
    var who = (state.settings.partnerName || "there");
    var msg = "Hi " + who + "! Please be my accountability buddy 💜\nHere's my live FocusFlow progress:\n" + partnerLink() + "\n" + buildReport();
    window.open("https://wa.me/" + phone + "?text=" + encodeURIComponent(msg), "_blank");
  });

  // settings
  $("myNameInput").addEventListener("input", function () {
    state.settings.name = $("myNameInput").value; save(); renderToday();
  });
  $("soundToggle").addEventListener("change", function () {
    state.settings.sound = $("soundToggle").checked; save();
    if (state.settings.sound) { ensureAudio(); playAlarmSound(); }
  });
  $("vibrationToggle").addEventListener("change", function () {
    state.settings.vibration = $("vibrationToggle").checked; save();
    if (state.settings.vibration) vibrate();
  });

  // alarms UI
  $("enableNotifsBtn").addEventListener("click", async function () {
    ensureAudio();
    var plugin = nativePlugin();
    if (plugin && plugin.requestPermissions) {
      try {
        var res = await plugin.requestPermissions();
        updateNotifStatus();
        if (res && res.display === "granted") {
          await scheduleNativeReminders();
          toast("Native alarms ON 🔔 — prayers & habits will notify even when the app is closed");
        } else {
          toast("Notifications not allowed yet — alarms will still ring inside the app");
        }
      } catch (e) { toast("Notification permission error: " + e.message); }
      return;
    }
    if (!("Notification" in window)) { $("notifStatus").textContent = "This browser does not support notifications."; return; }
    Notification.requestPermission().then(function (p) {
      updateNotifStatus();
      toast(p === "granted" ? "Notifications allowed 🔔" : "Notifications not allowed — alarms will still ring inside the app");
    });
  });
  $("testAlarmBtn").addEventListener("click", function () {
    ensureAudio();
    var h = activeHabits()[0];
    fireAlarm({
      habitId: h ? h.id : null, time: null,
      title: "Test alarm ⏰",
      body: h ? h.name : "Your alarm system works!",
      tiny: h ? ("Tiny version: " + (h.tiny || "")) : "",
    });
  });
  $("alarmDoneBtn").addEventListener("click", alarmDone);
  $("alarmSnoozeBtn").addEventListener("click", alarmSnooze);
  $("alarmTinyBtn").addEventListener("click", alarmTiny);

  // day-by-day history picker
  $("dayPicker").max = todayKey();
  $("dayPicker").value = selectedDate;
  $("dayPicker").addEventListener("change", function () { setSelectedDate($("dayPicker").value); });
  $("prevDayBtn").addEventListener("click", function () { stepDay(-1); });
  $("nextDayBtn").addEventListener("click", function () { stepDay(1); });
  $("yesterdayBtn").addEventListener("click", function () {
    var d = new Date(); d.setDate(d.getDate() - 1); setSelectedDate(todayKey(d));
  });
  $("todayDateBtn").addEventListener("click", function () { setSelectedDate(todayKey()); });
  $("heatmap").addEventListener("click", function (ev) {
    var cell = ev.target.closest("button[data-date]");
    if (cell) setSelectedDate(cell.getAttribute("data-date"));
  });

  // report actions
  $("copyReportBtn").addEventListener("click", function () {
    copyText(buildReport(), "Report copied 📋");
  });
  $("shareReportBtn").addEventListener("click", function () {
    var phone = (state.settings.partnerPhone || "").replace(/[^\d]/g, "");
    window.open("https://wa.me/" + phone + "?text=" + encodeURIComponent(buildReport()), "_blank");
  });

  // jobs tracker
  resetJobForm();
  renderJobs();
  $("jobForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var data = {
      company: $("jobCompany").value.trim(),
      role: $("jobRole").value.trim(),
      type: $("jobType").value,
      status: $("jobStatus").value,
      appliedDate: $("jobAppliedDate").value || todayKey(),
      deadline: $("jobDeadline").value || "",
      followUpDate: $("jobFollowUpDate").value || "",
      link: $("jobLink").value.trim(),
      notes: $("jobNotes").value.trim(),
    };
    if (!data.company || !data.role) return;
    var id = $("jobId").value;
    if (id) {
      var j = (state.jobs || []).filter(function (x) { return x.id === id; })[0];
      if (j) Object.assign(j, data);
      toast("Application updated ✓");
    } else {
      state.jobs = state.jobs || [];
      state.jobs.push(Object.assign({ id: uid("job") }, data));
      toast("Application saved 💼 " + data.company);
    }
    save(); resetJobForm(); renderJobs();
  });
  $("cancelJobEditBtn").addEventListener("click", function () { resetJobForm(); });
  $("jobsList").addEventListener("click", function (ev) {
    if (ev.target.closest("#jobsAddTile")) {
      resetJobForm();
      $("jobForm").scrollIntoView({ behavior: "smooth" });
      setTimeout(function () { $("jobCompany").focus(); }, 350);
      return;
    }
    var btn = ev.target.closest("button[data-jact]");
    if (!btn) return;
    var id = btn.getAttribute("data-id"), act = btn.getAttribute("data-jact");
    var job = (state.jobs || []).filter(function (x) { return x.id === id; })[0];
    if (!job) return;
    if (act === "del") {
      if (!confirm("Delete application “" + job.company + "”?")) return;
      state.jobs = state.jobs.filter(function (x) { return x.id !== id; });
      toast("Application deleted");
    } else if (act === "advance") {
      var next = JOB_FLOW[JOB_FLOW.indexOf(job.status) + 1];
      if (next) { job.status = next; toast("Moved to " + next + " → " + job.company); }
    } else if (act === "edit") {
      $("jobId").value = job.id; $("jobCompany").value = job.company || ""; $("jobRole").value = job.role || "";
      $("jobType").value = job.type || "Private"; $("jobStatus").value = job.status || "Applied";
      $("jobAppliedDate").value = job.appliedDate || ""; $("jobDeadline").value = job.deadline || "";
      $("jobFollowUpDate").value = job.followUpDate || ""; $("jobLink").value = job.link || "";
      $("jobNotes").value = job.notes || "";
      $("jobFormTitle").textContent = "Edit application";
      $("cancelJobEditBtn").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    save(); renderJobs();
  });

  // Google Drive + file backup
  $("googleClientIdInput").value = state.settings.googleClientId || "";
  $("driveAutoToggle").checked = !!state.settings.driveAuto;
  $("googleClientIdInput").addEventListener("change", function () {
    state.settings.googleClientId = $("googleClientIdInput").value.trim(); save();
  });
  $("driveAutoToggle").addEventListener("change", function () {
    state.settings.driveAuto = $("driveAutoToggle").checked; save();
    setDriveStatus(state.settings.driveAuto ? "Auto-backup ON — changes will back up to Drive (after sign-in)." : "Auto-backup OFF.");
    if (state.settings.driveAuto) scheduleDriveAuto();
  });
  $("driveSignInBtn").addEventListener("click", driveSignIn);
  $("driveBackupBtn").addEventListener("click", function () { driveBackupNow(true); });
  $("driveRestoreBtn").addEventListener("click", driveRestoreNow);
  $("exportBackupBtn").addEventListener("click", exportBackupFile);
  $("importBackupInput").addEventListener("change", function () {
    var file = $("importBackupInput").files && $("importBackupInput").files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try { applyBackupObject(JSON.parse(String(reader.result || ""))); }
      catch (e) { toast("That file is not a readable FocusFlow backup"); }
    };
    reader.readAsText(file);
    $("importBackupInput").value = "";
  });

  // AI mentor + social pack + ring test
  renderMentorChat();
  renderSocialPack();
  $("socialPackBody").addEventListener("click", function (ev) {
    var b = ev.target.closest("button[data-copy]");
    if (!b) return;
    var texts = $("socialPackCard")._texts || {};
    copyText(texts[b.getAttribute("data-copy")] || "", "Copied ✓ Paste and post");
  });
  document.querySelectorAll("[data-mentor-q]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      ensureAudio();
      var typed = $("mentorInput").value.trim();
      var kind = btn.getAttribute("data-mentor-q");
      askMentor(kind, kind === "unstuck" && typed ? typed : "");
      $("mentorInput").value = "";
    });
  });
  $("mentorSendBtn").addEventListener("click", function () {
    var v = $("mentorInput").value.trim();
    if (!v) { toast("Type a line first — even one word helps"); return; }
    $("mentorInput").value = "";
    askMentor("chat", v);
  });
  $("mentorInput").addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") $("mentorSendBtn").click();
  });
  $("saveAiSettingsBtn").addEventListener("click", function () {
    state.settings.geminiKey = $("geminiKeyInput").value.trim();
    state.settings.careerGoal = $("careerGoalInput").value.trim();
    save();
    $("aiStatus").textContent = state.settings.geminiKey ? "Gemini key saved on this device ✓" : "Using built-in offline mentor.";
    toast("AI settings saved ✓");
  });
  $("ringPhoneBtn").addEventListener("click", function () { ringPhoneIn10(); });

  // native (APK) alarm scheduling for the next 7 days
  scheduleNativeReminders();

  // 1-second ticker: alarms + session clock; heavier renders each minute
  var lastMinute = -1;
  setInterval(function () {
    tickSession();
    checkAlarms();
    var m = new Date().getMinutes();
    if (m !== lastMinute) {
      lastMinute = m;
      var views = ["today", "habits"];
      views.forEach(function (v) { if (!$("view-" + v).classList.contains("hidden")) { renderToday(); } });
      if (!$("view-stats").classList.contains("hidden")) renderStats();
      if (!$("view-jobs").classList.contains("hidden")) renderJobs();
      if (state.session) renderSession();
    }
  }, 1000);

  // PWA install prompt
  var deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    toast("📲 Tap Install in your browser menu to add FocusFlow to your home screen", 6000);
    var t = $("toast");
    t.style.cursor = "pointer";
    t.onclick = function () {
      if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; }
      t.onclick = null; t.style.cursor = "";
    };
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
}

function updateNotifStatus() {
  var el = $("notifStatus");
  if (!el) return;
  var plugin = nativePlugin();
  if (plugin && plugin.checkPermissions) {
    plugin.checkPermissions().then(function (p) {
      el.textContent = "App notifications: " + (p ? p.display : "?") + (p && p.display === "granted" ? " ✓ Native alarms scheduled for the next 7 days." : " — tap Allow notifications above.");
    }).catch(function () { el.textContent = "App notifications: tap Allow notifications above."; });
    return;
  }
  if (!("Notification" in window)) el.textContent = "Notifications: not supported in this browser.";
  else el.textContent = "Notifications: " + Notification.permission + (Notification.permission === "granted" ? " ✓" : " — tap Allow notifications above.");
}

function copyText(text, okMsg) {
  function done() { toast(okMsg); }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
  } else { fallbackCopy(text); done(); }
}
function fallbackCopy(text) {
  var ta = document.createElement("textarea");
  ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  ta.remove();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
