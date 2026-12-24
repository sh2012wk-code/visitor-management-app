/**
 * フロントエンド共通API通信処理
 *
 * HTTP通信・JSON解析・レスポンス検証・エラー処理を
 * 共通化し、画面固有の処理と分離する。
 */

// API通信に関するエラー情報を保持する
export class ApiError extends Error {
    constructor(message, {
        kind,
        status = null,
        code = null,
        fieldErrors = undefined
    } = {}) {
        super(message);

        this.name = "ApiError";
        this.kind = kind;
        this.status = status;
        this.code = code;
        this.fieldErrors = fieldErrors;
    }
}

// JSONオブジェクトであることを確認する
function isObject(value) {
    return (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value)
    );
}

// 共通レスポンス形式に適合しない場合のエラー
function createInvalidResponseError(status) {
    return new ApiError(
        "サーバーからの応答を確認できませんでした。",
        {
            kind: "invalid_response",
            status,
            code: "INVALID_RESPONSE"
        }
    );
}

/**
 * APIへリクエストを送信する
 *
 * @param {string} path - リクエスト先
 * @param {object} options - HTTPメソッド・送信データ
 * @returns {Promise<object>} 正常レスポンスのdata
 */
export async function requestApi(
    path,
    { method = "GET", body } = {}
) {
    const options = {
        method,
        headers: {
            Accept: "application/json"
        },
        mode: "same-origin",
        cache: "no-store",
        redirect: "error"
    };

    // 送信データが指定された場合はJSON形式に変換する
    if (body !== undefined) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;

    // HTTP通信を実行する
    try {
        response = await fetch(path, options);
    } catch {
        throw new ApiError(
            "サーバーとの通信に失敗しました。",
            {
                kind: "network",
                code: "NETWORK_ERROR"
            }
        );
    }

    let result;

    // レスポンスをJSONとして解析する
    try {
        result = await response.json();
    } catch {
        throw createInvalidResponseError(response.status);
    }

    // 正常・異常レスポンス共通の形式を検証する
    if (!isObject(result)) {
        throw createInvalidResponseError(response.status);
    }

    // HTTP通信が正常終了した場合
    if (response.ok) {
        if (
            result.success !== true ||
            !isObject(result.data)
        ) {
            throw createInvalidResponseError(response.status);
        }

        return result.data;
    }

    // APIが異常レスポンスを返した場合
    if (
        result.success !== false ||
        !isObject(result.error) ||
        typeof result.error.code !== "string" ||
        typeof result.error.message !== "string"
    ) {
        throw createInvalidResponseError(response.status);
    }

    const apiError = result.error;
    const fieldErrors = apiError.field_errors;

    // 項目エラーが存在する場合は形式を確認する
    if (
        fieldErrors !== undefined &&
        (
            !isObject(fieldErrors) ||
            !Object.values(fieldErrors).every(
                value => typeof value === "string"
            )
        )
    ) {
        throw createInvalidResponseError(response.status);
    }

    // APIから返されたエラー情報を画面側へ渡す
    throw new ApiError(apiError.message, {
        kind: "api",
        status: response.status,
        code: apiError.code,
        fieldErrors
    });
}