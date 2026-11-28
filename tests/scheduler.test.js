const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createScheduler } = require('../src/scheduler');
const { createClock } = require('../src/utils/date');

describe('scheduler', () => {
    it('registers all 7 cron jobs in Asia/Almaty once and triggers the expected task methods', () => {
        const jobs = [];
        const calls = [];
        const clock = createClock({ initialSimulatedDate: '2026-04-04' });

        const tasks = {
            sendMorningTask: (d) => calls.push(['sendMorningTask', d]),
            sendWarning: (h, sat) => calls.push(['sendWarning', h, sat]),
            sendDeadline: (d) => calls.push(['sendDeadline', d]),
            checkRamadanCountdown: () => calls.push(['checkRamadanCountdown'])
        };

        const scheduler = createScheduler({
            tasks,
            clock,
            timezone: 'Asia/Almaty',
            cronLib: {
                schedule: (expr, fn, opts) => jobs.push({ expr, fn, opts })
            }
        });

        scheduler.scheduleTasks();
        scheduler.scheduleTasks(); // idempotent on WhatsApp reconnect

        assert.equal(jobs.length, 7);
        assert.deepEqual(
            jobs.map(j => j.expr),
            [
                '0 6 * * 1-6',
                '0 21 * * 1-5',
                '59 23 * * 1-5',
                '0 21 * * 6',
                '0 21 * * 0',
                '59 23 * * 0',
                '5 6 * * 1-6'
            ]
        );
        for (const job of jobs) {
            assert.deepEqual(job.opts, { timezone: 'Asia/Almaty' });
            job.fn();
        }

        assert.deepEqual(calls, [
            ['sendMorningTask', '2026-04-04'],
            ['sendWarning', 3, undefined],
            ['sendDeadline', '2026-04-04'],
            ['sendWarning', 0, true],
            ['sendWarning', 3, undefined],
            ['sendDeadline', '2026-04-04'],
            ['checkRamadanCountdown']
        ]);
    });
});
