# AGENTS.md

Guide for AI coding agents working on `khatym-bot`.

## Architecture Overview

`khatym-bot` is a CommonJS Node.js WhatsApp bot (`@whiskeysockets/baileys`) structured around a thin composition root (`main.js`) that wires factory-constructed modules with explicit dependency injection (`{ whatsapp, store, clock, config }`). Pure domain calculations and message formatters are separated from Baileys and filesystem I/O so the entire test suite runs offline and deterministically.

### Module Map

| Path | Responsibility |
| --- | --- |
| `main.js` | Entry point: registers process error handlers, validates config, loads `stats.json`, wires all factories, connects WhatsApp, and starts the 30-min health check. |
| `src/config/index.js` | Loads `.env` via `dotenv`, exports `config`, constants (`TIMEZONE`, `START_DATE`, `START_JUZ_1`, `START_JUZ_5`, `STATS_FILE`, `RAMADAN_DATE`, `AUTH_DIR`, `LID_CACHE_TTL`, `VALID_REACTIONS_BASE`, `RAMADAN_THRESHOLDS`, `REMINDER_QUOTES`), and `validateConfig()`. |
| `src/storage/statsStore.js` | `createDefaultDb()`, `normalizeDb()`, and `createStatsStore(filePath)` with synchronous `load()` and serialized atomic `save()` (temp file + rename). |
| `src/utils/jid.js` | Pure JID/ID helpers: `toBaileysJid`, `fromBaileysJid`, `cleanUserId`, `isLidJid`, `normalizeId`, `includesUser`, `findMatchingId`. |
| `src/utils/date.js` | Injectable Almaty clock (`createClock` with `simulatedDate` support) and pure date math (`getWorkingDaysCount`, `getWeekDates`, `getLastWorkingDates`, `formatDateToKazakh`). |
| `src/whatsapp/client.js` | `createWhatsAppClient`: Baileys socket lifecycle, QR printing, reconnect timer, event handler binding, dynamic `getSocket()`, and `safeSendWithMentions()`. |
| `src/whatsapp/lidResolver.js` | `createLidResolver`: resolves hidden WhatsApp LIDs via `db.lid_map` → 5-min TTL cache → `sock.signalRepository.lidMapping.getPNForLID` → `sock.groupMetadata` (5s timeout). |
| `src/services/khatym.js` | Pure Quran/domain helpers: `getJuz1`, `getJuz5`, `getPagesForJuz`, `stripEmojiModifiers`, `isValidReaction`, `findPastMsgDate`, `parseQuotedTaskDate`, `getRamadanCountdown`. |
| `src/services/reports.js` | Pure Kazakh message & report builders (registration, morning task/milestones, early close, warning, deadline, Ramadan countdown, weekly/khatm/status/daily reports, help text). |
| `src/services/tasks.js` | `createTaskService`: orchestrates workflows (`sendRegistrationMessages`, `sendMorningTask`, `sendWarning`, `sendDeadline`, `checkAllReadAndCloseEarly`, `checkRamadanCountdown`, `sendWeeklyStats`, `sendKhatmStats`). |
| `src/services/alerts.js` | `createAlertService`: Telegram alert sender (`https.get`), `unhandledRejection`/`uncaughtException` hooks, and periodic memory/connection health check. |
| `src/handlers/readingHandler.js` | `createReadingHandler`: handles registration reactions, today/past task reactions, strike decrements/restorations, and quoted `+` replies. |
| `src/handlers/commandHandler.js` | `createCommandHandler`: parses and executes all `!` admin commands. |
| `src/handlers/messageHandler.js` | `createMessageHandler` + pure extractors (`unwrapMessage`, `extractMessageText`, `extractQuotedText`): adapts Baileys `messages.reaction` and `messages.upsert` events, resolves LIDs, and routes to reading/command handlers. |
| `src/scheduler.js` | `createScheduler`: idempotently registers 7 `node-cron` jobs in `Asia/Almaty`. |

Unit tests mirror `src/` under `tests/`:
`tests/utils/{jid,date}.test.js`, `tests/storage/statsStore.test.js`, `tests/services/{khatym,reports,tasks}.test.js`, `tests/whatsapp/lidResolver.test.js`, `tests/handlers/{readingHandler,commandHandler,messageHandler}.test.js`, `tests/scheduler.test.js`.

## Where to Make Common Changes

- **Add or modify a bot command:** Edit `src/handlers/commandHandler.js`, update `buildHelpMessage()` in `src/services/reports.js` if user-facing, and add tests in `tests/handlers/commandHandler.test.js`.
- **Change reading/reaction/`+` reply tracking or strike rules:** Edit `src/handlers/readingHandler.js` (and pure matching/parsing helpers in `src/services/khatym.js`). Update `tests/handlers/readingHandler.test.js` and `tests/services/khatym.test.js`.
- **Change Kazakh message wording or report calculations:** Edit `src/services/reports.js` and `tests/services/reports.test.js`.
- **Change cron timing or scheduled workflows:** Edit `src/scheduler.js` and/or `src/services/tasks.js`, then update `tests/scheduler.test.js` and `tests/services/tasks.test.js`.
- **Change persistence or `stats.json` schema:** Edit `createDefaultDb()`, `normalizeDb()`, and `save()` in `src/storage/statsStore.js` and update `tests/storage/statsStore.test.js`.
- **Add environment variables or constants:** Edit `src/config/index.js` and `.env.example` (keep `validateConfig()` separate so modules stay importable in tests).

## Commands

```bash
# Run the bot
node main.js

# Run with PM2 (production config in ecosystem.config.js)
pm2 start ecosystem.config.js

# Syntax-check all JS files
for f in $(find main.js src tests -type f -name '*.js' | sort); do node --check "$f"; done

# Run full test suite (Node built-in runner: node --test tests)
npm test

# Run a single test file
node --test tests/handlers/commandHandler.test.js
```

## Code Conventions

- **Module system:** CommonJS (`require` / `module.exports`). Do not mix ESM syntax.
- **Dependencies:** Keep dependencies minimal; use Node built-ins (`node:test`, `node:assert/strict`, `fs`, `https`, `os`, `path`).
- **Purity & DI:** Keep `src/utils/*`, `src/services/khatym.js`, and `src/services/reports.js` free of I/O and Baileys imports. Use `create*(deps)` factories for stateful/I/O modules so tests can pass in-memory fakes.
- **Error handling:** Guard async task/event boundaries with `try/catch` and `console.error`. Do not register `process.on(...)` or call `process.exit()` inside library modules (only in `src/services/alerts.js` and `validateConfig()`, invoked from `main.js`).
- **Clock abstraction:** Always read today's date through `clock.getAlmatyDateStr()` instead of raw `new Date()` so `!setdate`/`!resetdate` and unit tests remain deterministic.

## Critical Gotchas

- **Never touch live session/state files:** `auth_info_baileys/`, `stats.json`, and `.env` are gitignored live runtime data. Tests must use temporary directories (`os.tmpdir()`) or in-memory store mocks.
- **Socket replacement on reconnect:** `whatsapp.connect()` creates a new Baileys socket on every reconnect. Never capture `whatsapp.getSocket()` once at initialization; always call `whatsapp.getSocket()` or `whatsapp.sendMessage()` at invocation time.
- **Store reference & atomic saves:** `store.load()` replaces the internal `db` object — always access state via `store.db` or `store.getDb()`. `store.save()` snapshots `db` synchronously and chains async temp-file + `fs.promises.rename` writes (returns a Promise you can `await` in tests). Keep legacy `*_5` keys (`users_5`, `history_5`, `khatymCount_5`, `regMsgId_5`, `today.msgId_5`, `today.read_5`) intact for backward compatibility with existing `stats.json` files.
- **JID formats & LIDs:** Stored IDs use `@c.us`, while Baileys emits `@s.whatsapp.net` (sometimes with `:device`) or 15+ digit `@lid` IDs. Always compare users via `includesUser`, `findMatchingId`, or `normalizeId`, and convert outbound mentions via `toBaileysJid`. `isLidJid()` explicitly returns `false` for `@g.us` group JIDs.
- **Dual reaction paths & `fromMe` commands:** Baileys may emit reactions through either `messages.reaction` or `messages.upsert` (`reactionMessage`); both must stay wired to `readingHandler.handleReaction`. Admin commands intentionally allow `msg.key.fromMe === true` (e.g., running commands from Saved Messages).
- **Cron idempotency:** `connection === 'open'` fires on every WhatsApp reconnect; keep the `tasksScheduled` guard in `src/scheduler.js` so cron jobs are never duplicated.
- **Legacy `package.json` metadata:** `package.json` still lists `"main": "index.js"` and legacy `whatsapp-web.js`/`puppeteer` dependencies from before the Baileys migration, but the actual entry point (and PM2 script in `ecosystem.config.js`) is `main.js`.
