// 同一DB接続上で複数の処理を一括実行する
function withTransaction(db, callback) {
    if (db.isTransaction) {
        throw new Error(
            "トランザクションの二重開始はできません。"
        );
    }

    db.exec("BEGIN IMMEDIATE");

    try {
        const result = callback();

        // 同期処理専用とする
        if (result && typeof result.then === "function") {
            throw new Error(
                "非同期処理には対応していません。"
            );
        }

        db.exec("COMMIT");

        return result;
    } catch (error) {
        try {
            if (db.isTransaction) {
                db.exec("ROLLBACK");
            }
        } catch {
            // 元のエラーを失わないようにする
            console.error("ROLLBACKに失敗しました。");
        }

        throw error;
    }
}

module.exports = { withTransaction };
