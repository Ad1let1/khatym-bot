const { TIMEZONE, START_DATE } = require('../config');

function createClock({ timezone = TIMEZONE, initialSimulatedDate = null } = {}) {
    let simulatedDate = initialSimulatedDate;

    function getAlmatyDateStr(now = new Date()) {
        if (simulatedDate) return simulatedDate;
        const d = new Date(now.toLocaleString("en-US", { timeZone: timezone }));
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function getSimulatedDate() {
        return simulatedDate;
    }

    function setSimulatedDate(dateStr) {
        simulatedDate = dateStr;
    }

    function resetSimulatedDate() {
        simulatedDate = null;
    }

    function nowMs() {
        return Date.now();
    }

    return {
        getAlmatyDateStr,
        getSimulatedDate,
        setSimulatedDate,
        resetSimulatedDate,
        nowMs
    };
}

function getWorkingDaysCount(targetDateStr, startDate = START_DATE) {
    const start = new Date(startDate + 'T00:00:00');
    const target = new Date(targetDateStr + 'T00:00:00');
    if (target < start) return 0;
    let count = 0;
    let current = new Date(start);
    while (current < target) {
        if (current.getDay() !== 0) count++;
        current.setDate(current.getDate() + 1);
    }
    return count;
}

function getWeekDates(currentDateStr) {
    const dates = [];
    const d = new Date(currentDateStr + 'T00:00:00');
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.setDate(diff));
    for (let i = 0; i < 6; i++) {
        const temp = new Date(monday);
        temp.setDate(monday.getDate() + i);
        dates.push(`${temp.getFullYear()}-${String(temp.getMonth() + 1).padStart(2, '0')}-${String(temp.getDate()).padStart(2, '0')}`);
    }
    return dates;
}

function getLastWorkingDates(endDateStr, totalDays) {
    const dates = [];
    const d = new Date(endDateStr + 'T00:00:00');
    while (dates.length < totalDays) {
        if (d.getDay() !== 0) {
            dates.unshift(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
        }
        d.setDate(d.getDate() - 1);
    }
    return dates;
}

function formatDateToKazakh(dateStr) {
    const [year, month, day] = dateStr.split('-');
    return `${day}.${month}.${year}`;
}

module.exports = {
    createClock,
    getWorkingDaysCount,
    getWeekDates,
    getLastWorkingDates,
    formatDateToKazakh
};
