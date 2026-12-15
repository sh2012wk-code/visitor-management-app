const { ValidationError } = require("./errors");

const {
    isValidDate,
    isValidMonth
} = require("./date");

// 入力項目ごとのエラーを生成する
function fail(field, message) {
    throw new ValidationError({
        [field]: message
    });
}

// JSONオブジェクト・許可キー・必須キーを検証する
function validateObject(
    value,
    allowedKeys,
    requiredKeys = [],
    field = "body"
) {
    if (
        value === null ||
        typeof value !== "object" ||
        Array.isArray(value)
    ) {
        fail(field, "オブジェクトを指定してください。");
    }

    for (const key of Object.keys(value)) {
        if (!allowedKeys.includes(key)) {
            const path = field === "body"
                ? key
                : `${field}.${key}`;

            fail(path, "未定義の項目です。");
        }
    }

    for (const key of requiredKeys) {
        if (!Object.hasOwn(value, key)) {
            const path = field === "body"
                ? key
                : `${field}.${key}`;

            fail(path, "必須キーがありません。");
        }
    }

    return value;
}

// 文字列の正規化・必須・文字数検証
function validateText(value, field, options = {}) {
    const {
        label = field,
        maxLength = Infinity,
        required = false
    } = options;

    if (value === null || value === undefined) {
        if (required) {
            fail(field, `${label}を入力してください。`);
        }

        return null;
    }

    if (typeof value !== "string") {
        fail(field, `${label}は文字列で入力してください。`);
    }

    const text = value.trim();

    if (text === "") {
        if (required) {
            fail(field, `${label}を入力してください。`);
        }

        return null;
    }

    if (text.includes("\0")) {
        fail(field, `${label}に使用できない文字があります。`);
    }

    if ([...text].length > maxLength) {
        fail(
            field,
            `${label}は${maxLength}文字以内で入力してください。`
        );
    }

    return text;
}

// 日付・年月の共通検証
function validateDateValue(
    value,
    field,
    options,
    isValid,
    format
) {
    const {
        label = field,
        required = false,
        min,
        max
    } = options;

    const text = validateText(value, field, {
        label,
        required
    });

    if (text === null) {
        return null;
    }

    if (!isValid(text)) {
        fail(
            field,
            `${label}は正しい${format}形式で入力してください。`
        );
    }

    if (min !== undefined && text < min) {
        fail(field, `${label}は${min}以降にしてください。`);
    }

    if (max !== undefined && text > max) {
        fail(field, `${label}は${max}以前にしてください。`);
    }

    return text;
}

function validateDate(value, field, options = {}) {
    return validateDateValue(
        value, field, options, isValidDate, "YYYY-MM-DD"
    );
}

function validateMonth(value, field, options = {}) {
    return validateDateValue(
        value, field, options, isValidMonth, "YYYY-MM"
    );
}

// 選択値の検証
function validateChoice(
    value,
    field,
    choices,
    options = {}
) {
    const label = options.label ?? field;
    const text = validateText(value, field, options);

    if (text !== null && !choices.includes(text)) {
        fail(field, `${label}を正しく選択してください。`);
    }

    return text;
}

// メールアドレスの検証
function validateEmail(value, field = "email") {
    const text = validateText(value, field, {
        label: "メールアドレス",
        maxLength: 254
    });

    if (
        text !== null &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
    ) {
        fail(field, "メールアドレスの形式が正しくありません。");
    }

    return text;
}

// パスパラメーターのIDを検証する
function validateId(value, field = "id") {
    if (
        typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)
    ) {
        fail(field, "IDが正しくありません。");
    }

    const id = Number(value);

    if (!Number.isSafeInteger(id)) {
        fail(field, "IDが正しくありません。");
    }

    return id;
}

// 配列の型・最大件数を検証する
function validateArray(value, field, maxItems) {
    if (!Array.isArray(value)) {
        fail(field, "配列を指定してください。");
    }

    if (value.length > maxItems) {
        fail(field, `${maxItems}件以内で指定してください。`);
    }

    return value;
}

// 配列内の重複を検証する
function validateUnique(values, field) {
    if (new Set(values).size !== values.length) {
        fail(field, "同じ項目を重複して指定できません。");
    }

    return values;
}

// boolean型の検証
function validateBoolean(value, field) {
    if (typeof value !== "boolean") {
        fail(field, "真偽値を指定してください。");
    }

    return value;
}

module.exports = {
    validateObject,
    validateText,
    validateDate,
    validateMonth,
    validateChoice,
    validateEmail,
    validateId,
    validateArray,
    validateUnique,
    validateBoolean
};
