const { AppError } = require("../utils/errors");

// Expressの共通エラーハンドラー
function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    // JSONの解析に失敗した場合
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            error: {
                code: "INVALID_JSON",
                message: "JSON形式が正しくありません。"
            }
        });
    }

    // リクエストボディの読み込みエラー
    if (
        error.type === "entity.too.large" ||
        error.type === "charset.unsupported" ||
        error.type === "encoding.unsupported"
    ) {
        return res.status(400).json({
            success: false,
            error: {
                code: "VALIDATION_ERROR",
                message: "リクエストの形式または容量が不正です。"
            }
        });
    }

    // 想定済みの業務エラー・入力エラー
    if (error instanceof AppError && error.status < 500) {
        const body = {
            code: error.code,
            message: error.message
        };

        if (error.fieldErrors !== undefined) {
            body.field_errors = error.fieldErrors;
        }

        return res.status(error.status).json({
            success: false,
            error: body
        });
    }

    // 個人情報やSQLの詳細を出力しない
    console.error("サーバー内部エラーが発生しました。");

    return res.status(500).json({
        success: false,
        error: {
            code: "INTERNAL_ERROR",
            message: "サーバー内部エラーが発生しました。"
        }
    });
}

module.exports = { errorHandler };
