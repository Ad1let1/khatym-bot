const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    createClock,
    getWorkingDaysCount,
    getWeekDates,
    getLastWorkingDates,
    formatDateToKazakh
} = require('../../src/utils/date');

describe('utils/date', () => {
    describe('createClock', () => {
        it('formats real Date in Asia/Almaty timezone (UTC+5)', () => {
            const clock = createClock({ timezone: 'Asia/Almaty' });
            // 2026-03-10T20:30:00Z is 2026-03-11 01:30 in Asia/Almaty
            assert.equal(clock.getAlmatyDateStr(new Date('2026-03-10T20:30:00Z')), '2026-03-11');
            // 2026-03-10T10:00:00Z is 2026-03-10 15:00 in Asia/Almaty
            assert.equal(clock.getAlmatyDateStr(new Date('2026-03-10T10:00:00Z')), '2026-03-10');
        });

        it('supports setting, reading, and resetting simulatedDate', () => {
            const clock = createClock();
            assert.equal(clock.getSimulatedDate(), null);

            clock.setSimulatedDate('2026-05-15');
            assert.equal(clock.getSimulatedDate(), '2026-05-15');
            assert.equal(clock.getAlmatyDateStr(new Date('2026-01-01T00:00:00Z')), '2026-05-15');

            clock.resetSimulatedDate();
            assert.equal(clock.getSimulatedDate(), null);
            assert.equal(clock.getAlmatyDateStr(new Date('2026-01-01T12:00:00Z')), '2026-01-01');
        });
    });

    describe('formatDateToKazakh', () => {
        it('formats YYYY-MM-DD as DD.MM.YYYY', () => {
            assert.equal(formatDateToKazakh('2026-02-16'), '16.02.2026');
            assert.equal(formatDateToKazakh('2027-01-05'), '05.01.2027');
        });
    });

    describe('getWorkingDaysCount', () => {
        it('returns 0 on START_DATE and before START_DATE', () => {
            assert.equal(getWorkingDaysCount('2026-02-16', '2026-02-16'), 0);
            assert.equal(getWorkingDaysCount('2026-02-10', '2026-02-16'), 0);
        });

        it('counts Mon-Sat and skips Sundays', () => {
            // 2026-02-16 is Monday
            assert.equal(getWorkingDaysCount('2026-02-17', '2026-02-16'), 1); // Tue
            assert.equal(getWorkingDaysCount('2026-02-21', '2026-02-16'), 5); // Sat
            assert.equal(getWorkingDaysCount('2026-02-22', '2026-02-16'), 6); // Sun (Mon..Sat counted)
            assert.equal(getWorkingDaysCount('2026-02-23', '2026-02-16'), 6); // Next Mon (Sun skipped)
            assert.equal(getWorkingDaysCount('2026-03-02', '2026-02-16'), 12); // Two full weeks = 12 working days
        });
    });

    describe('getWeekDates', () => {
        it('returns Monday through Saturday for any weekday in that week', () => {
            const expected = [
                '2026-02-16',
                '2026-02-17',
                '2026-02-18',
                '2026-02-19',
                '2026-02-20',
                '2026-02-21'
            ];
            assert.deepEqual(getWeekDates('2026-02-16'), expected); // Monday
            assert.deepEqual(getWeekDates('2026-02-19'), expected); // Thursday
            assert.deepEqual(getWeekDates('2026-02-21'), expected); // Saturday
        });

        it('maps Sunday back to the preceding Mon-Sat week including month boundary', () => {
            // 2026-03-01 is Sunday -> week is Mon Feb 23 .. Sat Feb 28
            assert.deepEqual(getWeekDates('2026-03-01'), [
                '2026-02-23',
                '2026-02-24',
                '2026-02-25',
                '2026-02-26',
                '2026-02-27',
                '2026-02-28'
            ]);
        });
    });

    describe('getLastWorkingDates', () => {
        it('returns N working days in chronological order, skipping Sundays', () => {
            // 2026-02-23 (Mon) back 3 working days -> Fri Feb 20, Sat Feb 21, Mon Feb 23
            assert.deepEqual(getLastWorkingDates('2026-02-23', 3), [
                '2026-02-20',
                '2026-02-21',
                '2026-02-23'
            ]);
        });

        it('skips endDate itself if endDate is Sunday', () => {
            assert.deepEqual(getLastWorkingDates('2026-02-22', 2), [
                '2026-02-20',
                '2026-02-21'
            ]);
        });
    });
});
