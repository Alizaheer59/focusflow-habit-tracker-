# FocusFlow — ADHD Habit Tracker 🧭

A daily habit system built for an ADHD brain: big buttons, tiny 2‑minute
versions of every habit, forgiving streaks, loud alarms with snooze,
**body‑doubling** focus sessions, and an **accountability (partner) view**.

- **Frontend:** mobile-first PWA (installable on Android/iPhone home screen)
- **Backend:** tiny zero-dependency Node server (`server.js`) for sync +
  body-doubling sessions + partner view. Data in `data/db.json`.
- **Local-first:** the app works offline on your phone; the server syncs when reachable.

## Run it (on your Mac)
```sh
cd ~/habit-tracker
node server.js          # or: npm start
```
- On this Mac: http://localhost:3000
- On your phone (same Wi-Fi): `http://YOUR-MAC-IP:3000` —
  find the IP with `ipconfig getifaddr en0` in Terminal.

## 📱 Install on your mobile (recommended: free HTTPS deploy)
Phone browsers only allow install/notifications on **secure (HTTPS)** sites,
so deploy once (free) and install from that link:

**Option A — Render (free, always-on URL)**
1. Push this folder to a GitHub repo (see your invoice app steps).
2. [render.com](https://render.com) → **New → Web Service** → connect the repo.
   - Build command: *(leave empty)* · Start command: `node server.js`
   - Region: Singapore (closest), Instance: Free
3. Deploy → you get `https://habit-tracker-xxxx.onrender.com`.
   Open it on your phone → **Install app** (below). Keep this URL private —
   anyone with it can see/edit the shared data (no accounts yet).

**Option B — same Wi-Fi quick test (today)**
Server on Mac + phone on same Wi-Fi → open `http://MAC-IP:3000`.
Works for trying it; over plain HTTP some phones won't offer “Install”
or notifications — use Option A for the permanent install.

**Option C — Railway / Fly.io / any Node host:** same start command
`node server.js`, set `PORT` if required by the host (the app reads it).
Note: free hosts may sleep/reset their disk — phone data is stored locally
first, so habits survive; server sync resumes when it's back.

### Android (Chrome)
1. Open your FocusFlow URL in Chrome.
2. Tap **⋮ → Install app** (or “Add to Home screen”) → **Install**.
3. Open **FocusFlow** from your home screen like a normal app.

### iPhone (Safari)
1. Open your FocusFlow URL in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open **FocusFlow** from your home screen. Then in the app:
   Stats tab → **Allow notifications**.

## Features
- **Today:** now/next habit card, one-tap check-offs, counters (water ×8),
  day progress %, tiny-version hints, celebration animation
- **Streaks:** every habit shows its 🔥 day streak; tapping Done today
  extends it (streaks count consecutive days — today still pending never
  breaks a streak), milestone toasts at 2/3/7/14/30/60/100 days
- **5 daily prayers:** Fajr/Dhuhr/Asr/Maghrib/Isha pre-loaded as habits
  (default times — edit each to your local mosque timetable)
- **Jobs tracker (💼 tab):** Government/Private applications with status
  pipeline (Saved → Applied → Shortlisted → Interview → Offer), deadlines
  with countdown, follow-up dates with alarms, one-tap status advance
- **Alarms:** per-habit times, full-screen alarm (sound + vibration +
  notification), **Done / Snooze 5 min / Tiny version** buttons.
  In the Android APK, alarms are also scheduled as native notifications
  7 days ahead (Capacitor Local Notifications, exact alarms) so they fire
  when the app is closed — tap **Allow notifications** in Stats first
- **Body doubling:** intention + 10/25/50/90-min timer ring, virtual buddy
  presence messages, partner can join with a session code, “I'm here”
  check-ins, sound alarm at the end
- **External monitoring:** accountability partner link (`?view=partner`,
  read-only live progress), WhatsApp share of the link + daily report
- **Stats:** 5-week heatmap (tap any date) + date picker with ‹ › —
  full day-by-day history (habits + prayers + jobs applied that day),
  forgiving streaks, copyable daily report. History is stored by date
  inside the app and never expires
- **Google Drive backup:** sign in with Google (free Client ID, see the
  in-app help in Stats) → backup/restore via Drive's private app folder,
  optional auto-backup; plus Export/Import a backup JSON file anywhere
- Pre-loaded example habits (edit/delete freely): sunlight walk, exercise,
  water, deep work, inbox, post content, follow-ups, learning, wind-down, sleep

## Android APK (light, ~4 MB, free)
The `android/` Capacitor project builds a sideloadable APK — no Play Store
account needed for your own phone. One-time free tools: Temurin JDK 21 +
Android SDK command-line tools (see `android/local.properties` for the SDK
path used here). Rebuild after any web change:
```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_SDK_ROOT=/opt/homebrew/share/android-commandlinetools
npx cap sync android
cd android && ./gradlew assembleDebug   # if the wrapper download stalls, use a direct Gradle 8.11.1 binary
cp app/build/outputs/apk/debug/app-debug.apk ../FocusFlow.apk
```
Install: send `FocusFlow.apk` to the phone (LocalSend/USB), allow
“Install unknown apps” for the source, tap to install. Updating = install
the new APK over the old (same signature, data kept). For exact-time
alarms on Android 12+, also allow **Alarms & reminders** for FocusFlow in
phone Settings, and set Battery to **Unrestricted** if alarms feel delayed.

## AI Mentor + Daily Social Post Pack (added Dec 2026)
- **🤖 Mentor tab:** chat coach that knows today's progress, streaks and job
  follow-ups. Quick actions: Plan my day, I'm stuck (break-down), Post idea,
  Health reset. Works offline with built-in coaching; add a free **Gemini API
  key** (aistudio.google.com/apikey → paste in Mentor tab → Save) for full AI
  chat. The key is stored only in this app's local/server storage — never share it.
- **📣 Social post pack (Today tab):** deterministic daily topic from a
  14-topic AI-marketing rotation with ready **Instagram / LinkedIn / Facebook / X**
  texts + Copy buttons. A daily **18:30 habit** ("Post on social media")
  alarms in-app; the same pack is sent to Telegram at 18:30 by the reels bot
  (`~/reel-alerts/reel_alerts.py --social`, launchd `com.aliz.socialpost`).
- **📱 Ring my phone test (Stats):** schedules a native notification 10s out
  in the APK (Capacitor Local Notifications; allow notifications + exact
  alarms), in-app alarm overlay on web.
- **Cloud/live:** this same server deploys free on Render (Option A above) —
  the PWA then runs at its HTTPS URL with Mentor/sync; remember the free-disk
  caveat for `db.json`. Gemini key is entered per-device in the app settings.

## Honest limits (read once)
- **Alarms:** browsers throttle background timers. The alarm rings reliably
  while FocusFlow is open/recently used; on iPhone, keep it installed on the
  home screen and recently opened. For wake-ups, also set your phone Clock
  alarm as backup. (True background push needs Firebase/APNs — a v2 upgrade.)
- **No accounts yet:** anyone with your URL can view/edit. Deploy URL = private link.
- Free hosts may sleep; data on your phone persists regardless (local-first).

## Project layout
```
server.js            zero-dependency API + static server (node server.js)
public/
  index.html         app UI (Today / Habits / Focus / Stats + partner view)
  app.js             state, alarms, timers, sync, PWA install handling
  style.css
  manifest.webmanifest / sw.js   PWA install + offline shell
  icons/             192 / 512 / Apple touch icons
data/db.json         server data (auto-created, gitignored)
```

## API (for tinkerers)
- `GET  /api/health` · `GET/POST /api/state` (habits/checkins/settings sync)
- `GET/POST /api/sessions` · `POST /api/sessions/:id/join|heartbeat|end`

Built for Mohammed Munwar Ali Zaheer · [www.munwarali.in](https://www.munwarali.in)
