const cron = require('node-cron');
const { TIMEZONE } = require('./config');

function createScheduler({ tasks, clock, timezone = TIMEZONE, cronLib = cron }) {
    let tasksScheduled = false;

    function scheduleTasks() {
        if (tasksScheduled) return;
        tasksScheduled = true;

        cronLib.schedule('0 6 * * 1-6', () => tasks.sendMorningTask(clock.getAlmatyDateStr()), { timezone });
        cronLib.schedule('0 21 * * 1-5', () => tasks.sendWarning(3), { timezone });
        cronLib.schedule('59 23 * * 1-5', () => tasks.sendDeadline(clock.getAlmatyDateStr()), { timezone });
        cronLib.schedule('0 21 * * 6', () => tasks.sendWarning(0, true), { timezone });
        cronLib.schedule('0 21 * * 0', () => tasks.sendWarning(3), { timezone });
        cronLib.schedule('59 23 * * 0', () => tasks.sendDeadline(clock.getAlmatyDateStr()), { timezone });

        // Персональды DM — күн сайын 22:00-де тексеру (аптасына 1 рет жібереді) (уақытша өшірілді / временно отключено)
        // cronLib.schedule('0 22 * * 1-6', () => tasks.sendPersonalReminders(), { timezone });

        // Рамазанға кері санақ — күн сайын таңғы 06:05-те тексеру
        cronLib.schedule('5 6 * * 1-6', () => tasks.checkRamadanCountdown(), { timezone });
    }

    return {
        scheduleTasks
    };
}

module.exports = {
    createScheduler
};
