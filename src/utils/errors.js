// APIで使用するエラーコードとHTTPステータス
const ERROR_STATUS = Object.freeze({
    VALIDATION_ERROR: 400,
    INVALID_JSON: 400,
    FOLLOWUP_EMPTY: 400,
    NOT_FOUND: 404,
    DUPLICATE_VISITOR: 409,
    SURVEY_ALREADY_EXISTS: 409,
    VISIT_DATE_CONFLICT: 409,
    INTERNAL_ERROR: 500
});

class AppError extends Error {
    constructor(code, message, fieldErrors) {
        super(message);

        if (!Object.hasOwn(ERROR_STATUS, code)) {
            throw new Error("未定義のエラーコードです。");
        }

        this.name = "AppError";
        this.code = code;
        this.status = ERROR_STATUS[code];
        this.fieldErrors = fieldErrors;
    }
}

class ValidationError extends AppError {
    constructor(fieldErrors) {
        super(
            "VALIDATION_ERROR",
            "入力内容を確認してください。",
            fieldErrors
        );

        this.name = "ValidationError";
    }
}

module.exports = {
    AppError,
    ValidationError
};
