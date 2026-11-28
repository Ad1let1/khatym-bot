require('dotenv').config();

const TIMEZONE = 'Asia/Almaty';
const START_DATE = '2026-02-16';
const START_JUZ_1 = 21;
const START_JUZ_5 = 1;
const STATS_FILE = './stats.json';
const RAMADAN_DATE = '2027-02-07';
const AUTH_DIR = 'auth_info_baileys';

const LID_CACHE_TTL = 5 * 60 * 1000; // 5 минут
const HEALTH_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const HEALTH_MEMORY_THRESHOLD_MB = 1024;

// Базовые эмодзи без модификаторов — проверяем через stripEmojiModifiers
const VALID_REACTIONS_BASE = ['👍', '❤', '✅', '➕'];

const RAMADAN_THRESHOLDS = [120, 90, 60, 45, 30, 21, 14];

// Хадистер мен мотивациялық сөздер ротациясы
const REMINDER_QUOTES = [
    `📿 Аллаһ елшісі ﷺ : *«Кімде-кім Алланың кітабынан бір әріп оқыса, оған бір жақсылық (сауап) жазылады. Ал әрбір жақсылық он еселенеді. Мен „Әлиф, Ләм, Мимді“ бір әріп деп айтпаймын. Керісінше, „Әлиф“ — бір әріп, „Ләм“ — бір әріп, „Мим“ де — дербес бір әріп», — деген»*\n— (Имам Тирмизи)`,
    `📿 Аллаһ елшісі ﷺ : *«Құран оқыңдар, өйткені ол Қиямет күні оқыған адамына шапағатшы болады»*\n— (Муслим)`,
    `📿 Аллаһ елшісі ﷺ : *«Құранды шебер оқитын адам — ардақты періштелермен бірге болады»*\n— (Бухари, Муслим)`,
    `📿 Аллаһ елшісі ﷺ : *«Аллаһтың ең жақсы көретін ісі — аз болса да тұрақты істелетін іс»*\n— (Бухари, Муслим)`,
    `📿 Аллаһ елшісі ﷺ : *«Жүрегінде Құраны жоқ адам – қираған үй секілді»*\n— (Тирмизи)`,
    `📿 Аллаһ елшісі ﷺ : *«Ақиқатында, жүректер Алланы еске алумен тыныштық табады»*\n— (Ар-Рағд, 13:28)`,
    `📿 Аллаһ елшісі ﷺ : *\n«خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ»\n«Сендердің ең жақсыларың (ең абзалдарың) — Құранды үйреніп, оны басқаларға үйреткендерің»*\n— (Бухари 5027)`
];

const config = {
    TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    GROUP_ID: process.env.GROUP_ID,
    TIMEZONE,
    START_DATE,
    START_JUZ_1,
    START_JUZ_5,
    STATS_FILE,
    RAMADAN_DATE,
    AUTH_DIR,
    LID_CACHE_TTL,
    HEALTH_CHECK_INTERVAL_MS,
    HEALTH_MEMORY_THRESHOLD_MB,
    VALID_REACTIONS_BASE,
    RAMADAN_THRESHOLDS,
    REMINDER_QUOTES
};

function validateConfig(cfg = config) {
    if (!cfg.GROUP_ID) {
        console.error('❌ GROUP_ID .env файлында көрсетілмеген!');
        process.exit(1);
    }
}

module.exports = {
    config,
    validateConfig,
    TIMEZONE,
    START_DATE,
    START_JUZ_1,
    START_JUZ_5,
    STATS_FILE,
    RAMADAN_DATE,
    AUTH_DIR,
    LID_CACHE_TTL,
    HEALTH_CHECK_INTERVAL_MS,
    HEALTH_MEMORY_THRESHOLD_MB,
    VALID_REACTIONS_BASE,
    RAMADAN_THRESHOLDS,
    REMINDER_QUOTES
};
