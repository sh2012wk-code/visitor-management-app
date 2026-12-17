// 日本時間で日付を取得する
const jstFormatter = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

function getTodayJst(now = new Date()) {
    const parts = jstFormatter.formatToParts(now);

    const year = parts.find(
        (part) => part.type === "year"
    ).value.padStart(4, "0");

    const month = parts.find(
        (part) => part.type === "month"
    ).value;

    const day = parts.find(
        (part) => part.type === "day"
    ).value;

    return `${year}-${month}-${day}`;
}

function getCurrentMonthJst(now = new Date()) {
    return getTodayJst(now).slice(0, 7);
}

// DB保存用のUTC日時
function getNowUtc(now = new Date()) {
    return now.toISOString();
}

// 実在する日付か確認する
function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value.startsWith("0000-")
    ) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

// 実在する年月か確認する
function isValidMonth(value) {
    return (
        typeof value === "string" &&
        /^\d{4}-\d{2}$/.test(value) &&
        isValidDate(`${value}-01`)
    );
}

function normalizeTimestamp(value) {
    const timestamp = value.includes(" ")
        ? value.replace(" ","T") + "Z"
        :value;

    return new Date(timestamp).toISOString();
}

module.exports = {
    getTodayJst,
    getCurrentMonthJst,
    getNowUtc,
    isValidDate,
    isValidMonth,
    normalizeTimestamp
};
