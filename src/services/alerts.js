const https = require('https');
const {
    HEALTH_CHECK_INTERVAL_MS,
    HEALTH_MEMORY_THRESHOLD_MB
} = require('../config');

function createAlertService({ telegramToken, telegramChatId, httpsLib = https }) {
    function sendTelegramAlert(text) {
        if (!telegramToken || !telegramChatId) return;
        const url = `https://api.telegram.org/bot${telegramToken}/sendMessage?chat_id=${telegramChatId}&text=${encodeURIComponent(text)}`;
        httpsLib.get(url, () => {
            console.log('✅ Телеграмға ескерту сәтті жіберілді!');
        }).on('error', (e) => {
            console.error('❌ Телеграмға жіберуде қате:', e);
        });
    }

    function registerProcessErrorHandlers() {
        process.on('unhandledRejection', (reason) => {
            console.error('⚠️ Unhandled Promise Rejection:', reason);
            sendTelegramAlert(`🔴 БОТ ҚАТЕСІ (UnhandledRejection):\n${String(reason).substring(0, 500)}`);
        });

        process.on('uncaughtException', (err) => {
            console.error('🔴 Uncaught Exception:', err);
            sendTelegramAlert(`🔴 БОТ CRASH БОЛДЫ (UncaughtException):\n${err.message}\n\nPM2 автоматты қайта іске қосады.`);
            setTimeout(() => process.exit(1), 3000);
        });
    }

    function startHealthCheck({
        isConnected,
        getDb,
        intervalMs = HEALTH_CHECK_INTERVAL_MS,
        memoryThresholdMb = HEALTH_MEMORY_THRESHOLD_MB
    }) {
        return setInterval(() => {
            try {
                const state = isConnected() ? 'CONNECTED' : 'NOT_READY';
                const memUsage = process.memoryUsage();
                const heapMB = Math.round(memUsage.heapUsed / 1024 / 1024);
                console.log(`💓 Health check: state=${state}, heap=${heapMB}MB, today=${getDb().today.date}`);

                if (heapMB > memoryThresholdMb) {
                    console.warn('⚠️ Жады тым көп қолданылып жатыр! Restart ұсынылады.');
                    sendTelegramAlert(`⚠️ Бот жадысы ${heapMB}MB-қа жетті! Тұрақсыз болуы мүмкін.`);
                }
            } catch (e) {
                console.error('Health check қатесі:', e.message);
            }
        }, intervalMs);
    }

    return {
        sendTelegramAlert,
        registerProcessErrorHandlers,
        startHealthCheck
    };
}

module.exports = {
    createAlertService
};
