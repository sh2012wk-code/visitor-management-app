/**
 * 指定されたDB接続を使用するRepositoryを生成する。
 */
function createVisitorRepository(db) {

    function findAll() {
        const sql = `
            SELECT
                v.id,
                v.name,
                v.actual_visit_date,
                v.staff_name,
                v.visit_status,
                s.usage_intention,
                v.followup_status,
                v.next_followup_date,
                v.remarks
            FROM visitors AS v
            LEFT JOIN surveys AS s
                ON v.id = s.visitor_id
            ORDER BY v.id ASC
        `;

        return db.prepare(sql).all();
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