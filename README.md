# Khatym Bot

A WhatsApp bot (built with `@whiskeysockets/baileys`) that tracks daily Quran reading habits (1 juz/para per day, Monday–Saturday in `Asia/Almaty`) for a WhatsApp group. Messages are sent in Kazakh.

## Features

- **Daily tasks & milestones (06:00 Mon–Sat):** Publishes the day's juz and page range, plus celebrations for the halfway point (juz 15), final day (juz 30), every 50th reading day, and every 5th Khatym.
- **Reading & debt tracking:** Members mark completion with a reaction (`👍`, `❤️`, `✅`, `➕` — skin tones supported) on the task message, or reply `+` to a quoted task message to mark on-time reading or close past debts.
- **Reminders, deadlines & reports:**
  - `21:00` — Evening reminder tagging unread participants (closes early if everyone has finished).
  - `23:59` — Deadline close, strike tracking, Saturday weekly reports, and 30-day Khatym completion reports (Saturday's task stays open until Sunday `23:59`).
  - `06:05` — Ramadan countdown alerts on milestone days (`120, 90, 60, 45, 30, 21, 14` days left).
- **Monitoring:** Local JSON persistence (`stats.json`), 30-minute memory/connection health checks, and optional Telegram alerts for crashes, disconnects, or high memory usage.

## Prerequisites

- **Node.js `v20+`** (tested on `v20.20.0`; uses the built-in `node:test` runner)
- A WhatsApp account able to link a companion device via QR code (session files are stored locally in `auth_info_baileys/`)
- Optional: **PM2** for process supervision via `ecosystem.config.js`

## Setup & Configuration

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```

3. Configure environment variables in `.env`:

   | Variable | Required | Example | Description |
   | --- | --- | --- | --- |
   | `GROUP_ID` | Yes | `120363000000000000@g.us` | Target WhatsApp group JID (bot exits on startup if missing) |
   | `TELEGRAM_TOKEN` | No | `123456789:ABCdefGHIjklMNOpqrSTUvwxYZ` | Telegram Bot API token for error/auth/memory alerts |
   | `TELEGRAM_CHAT_ID` | No | `123456789` | Telegram chat ID to receive alerts |

4. Link WhatsApp on first run: start the bot and scan the QR code printed in the terminal. Credentials are saved under `auth_info_baileys/`. If the session is logged out, delete `auth_info_baileys/` and re-scan.

## Running & Testing

```bash
# Run directly
node main.js

# Run in production with PM2
pm2 start ecosystem.config.js

# Run the offline unit test suite (node --test tests)
npm test
```

## WhatsApp Commands

Admin commands can be sent in the group or in a private/self chat; replies go back to the chat where the command was sent (task/warning/deadline triggers publish to `GROUP_ID`).

| Command | Description |
| --- | --- |
| `!help` / `!команды` | Show admin command list |
| `!force_task` / `!force_task confirm` | Send today's task immediately (blocked on Sundays; requires `confirm` if a task is already open) |
| `!force_warning` | Send evening reminder to `GROUP_ID` |
| `!force_deadline` | Close the active deadline in `GROUP_ID` |
| `!force_weekly` | Send weekly report to the current chat |
| `!send_reg` | Send registration message to `GROUP_ID` |
| `!month` | Send Khatym summary report (hardcoded date `2026-03-21`) |
| `!status` | Short list of who has/hasn't read today |
| `!daily_stat` | Formatted daily read/unread report |
| `!all_ids` | List all registered participant IDs |
| `!add_new @User...` | Add mentioned users and backfill all past history + today |
| `!add_id <id>` | Silently add a single user ID |
| `!add_ids <id1> <id2>...` | Add multiple user IDs and backfill past history |
| `!remove_id <id>` | Remove a user ID from the group list |
| `!remove_all` | Clear all users and today's read list |
| `!mark_read <id> <today\|YYYY-MM-DD>` | Mark a user as read for today or a specific date |
| `!mark_read_all [today\|YYYY-MM-DD]` | Mark all users as read (defaults to `today`) |
| `!unmark_ids <today\|YYYY-MM-DD> <id1>...` | Remove read marks for one or more users |
| `!mark_late <id> <YYYY-MM-DD>` | Record a late read and decrement one strike |
| `!forgive_past` | Mark all users as read for every past history date (skips today) |
| `!fill_week` | Backfill hardcoded week (`2026-03-30`..`2026-04-04`) for all users |
| `!link_lid <LID> <phone>` | Map a WhatsApp Web/Desktop LID to a real phone number |
| `!setdate <YYYY-MM-DD>` | Override the bot's current date for testing |
| `!resetdate` | Return the bot clock to real `Asia/Almaty` time |

## Project Structure

```text
khatym-bot/
├── main.js                   # Composition root & startup wiring
├── ecosystem.config.js       # PM2 process configuration (runs main.js)
├── .env.example              # Environment variable template
├── src/
│   ├── config/index.js       # Env loading, validation, constants, quotes
│   ├── storage/statsStore.js # Atomic JSON persistence for stats.json
│   ├── utils/                # Pure JID normalization & Almaty date/clock helpers
│   ├── whatsapp/             # Baileys socket client & LID resolver
│   ├── services/             # Pure Quran/Khatym math, report formatters, task workflows, alerts
│   ├── handlers/             # Reaction/+ reply tracking, admin commands, Baileys event routing
│   └── scheduler.js          # Idempotent node-cron job registration
└── tests/                    # Unit tests mirroring src/ (node:test)
```
