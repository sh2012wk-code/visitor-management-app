/**
 * 指定されたDB接続を使用するRepositoryを生成する。
 */
function createVisitorRepository(db) {

    /**
     * 検索条件に一致する見学者情報を取得する。
     * 検索条件が指定されていない場合は全件取得する。
     */
    function findAll({ keyword = null, visit_date = null } = {}) {
        // 検索条件式と検索値を分離する
        const conditions = [];
        const params = [];

        let sql = `
            SELECT
                id,
                name,
                name_kana,
                actual_visit_date,
                staff_name,
                next_followup_date
            FROM visitors
        `;

        // 氏名・フリガナ・担当者の部分一致検索
        if (keyword !== null) {
            // LIKEの特殊文字をエスケープする
            const escapedKeyword = keyword.replace(/[\\%_]/g, "\\$&");
            const pattern = `%${escapedKeyword}%`;

            // 氏名・フリガナ・担当者のいずれかに一致する条件
            conditions.push(`(
                name LIKE ? ESCAPE '\\'
                OR name_kana LIKE ? ESCAPE '\\'
                OR staff_name LIKE ? ESCAPE '\\'
            )`);

            params.push(pattern, pattern, pattern);
        }

        // 見学日の完全一致検索
        if (visit_date !== null) {
            conditions.push("actual_visit_date = ?");
            params.push(visit_date);
        }

        // 指定された検索条件をANDで結合する
        if (conditions.length > 0) {
            sql += " WHERE " + conditions.join(" AND ");
        }
        // 見学日降順・同日はID降順
        sql += " ORDER BY actual_visit_date DESC, id DESC";

        // 検索値をパラメータとして渡し、取得結果を配列としてServiceに返す
        return db.prepare(sql).all(...params);
    }

    function create(visitor) {
        const sql = `
            INSERT INTO visitors (
                name,
                name_kana,
                phone,
                email,
                scheduled_date,
                actual_visit_date,
                staff_name,
                visit_status,
                followup_status,
                next_followup_date,
                remarks
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const result = db.prepare(sql).run(
            visitor.name,
            visitor.nameKana,
            visitor.phone,
            visitor.email,
            visitor.scheduledDate,
            visitor.actualVisitDate,
            visitor.staffName,
            visitor.visitStatus,
            visitor.followupStatus,
            visitor.nextFollowupDate,
            visitor.remarks
        );

        return result.lastInsertRowid; //登録した見学者のIDを呼び出し元に返す
    }

    return {
    findAll, //データ取得
    create //データ登録
    };
}

module.exports = {createVisitorRepository};