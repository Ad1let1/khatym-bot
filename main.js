const { config, validateConfig } = require('./src/config');
const { createStatsStore } = require('./src/storage/statsStore');
const { createClock } = require('./src/utils/date');
const { createAlertService } = require('./src/services/alerts');
const { createWhatsAppClient } = require('./src/whatsapp/client');
const { createLidResolver } = require('./src/whatsapp/lidResolver');
const { createTaskService } = require('./src/services/tasks');
const { createReadingHandler } = require('./src/handlers/readingHandler');
const { createCommandHandler } = require('./src/handlers/commandHandler');
const { createMessageHandler } = require('./src/handlers/messageHandler');
const { createScheduler } = require('./src/scheduler');

const alerts = createAlertService({
    telegramToken: config.TELEGRAM_TOKEN,
    telegramChatId: config.TELEGRAM_CHAT_ID
});

alerts.registerProcessErrorHandlers();
validateConfig(config);

const store = createStatsStore(config.STATS_FILE);
store.load();

const clock = createClock({ timezone: config.TIMEZONE });

let scheduler;
const whatsapp = createWhatsAppClient({
    authDir: config.AUTH_DIR,
    onOpen: () => scheduler.scheduleTasks(),
    onLoggedOut: () => alerts.sendTelegramAlert(`🔴 WhatsApp авторизация ҚАТЕСІ! QR-кодпен қайта кіріңіз.`)
});

const lidResolver = createLidResolver({
    getSocket: whatsapp.getSocket,
    getDb: store.getDb,
    ttlMs: config.LID_CACHE_TTL
});

const tasks = createTaskService({ whatsapp, store, clock, config });
scheduler = createScheduler({ tasks, clock, timezone: config.TIMEZONE });

const readingHandler = createReadingHandler({ store, clock, tasks, config });
const commandHandler = createCommandHandler({ store, clock, tasks });
const messageHandler = createMessageHandler({
    whatsapp,
    lidResolver,
    readingHandler,
    commandHandler,
    config
});

whatsapp.setEventHandlers({
    onReactions: messageHandler.handleReactionsEvent,
    onMessagesUpsert: messageHandler.handleMessagesUpsert
});

whatsapp.connect();

alerts.startHealthCheck({
    isConnected: whatsapp.isConnected,
    getDb: store.getDb,
    intervalMs: config.HEALTH_CHECK_INTERVAL_MS,
    memoryThresholdMb: config.HEALTH_MEMORY_THRESHOLD_MB
});
