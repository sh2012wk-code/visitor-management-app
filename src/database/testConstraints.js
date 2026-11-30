const db = require("./database");

function testConstraint(label, expectedError, callback) {
    try {
        callback();

        console.error(`${label}：テスト失敗`);
    } catch (error) {
        if (error.message.includes(expectedError)) {
            console.log(`${label}：テスト成功`);
            console.log(error.message);
        } else {
            console.error(`${label}：予期しないエラー`);
            console.error(error);
        }
    }
}

db.exec("BEGIN");

try {
    // CHECK制約の確認
    testConstraint("CHECK制約", "CHECK constraint failed", () => {
        db.prepare(`
            UPDATE visitors
            SET name = ?
            WHERE id = 1
        `).run("あ".repeat(51));
    });

    // UNIQUE制約の確認
    testConstraint("UNIQUE制約", "UNIQUE constraint failed", () => {
        db.prepare(`
            INSERT INTO surveys (
                visitor_id,
                response_date,
                usage_intention
            ) VALUES (?, ?, ?)
        `).run(1, "2026-11-30", "あり");
    });

    // FOREIGN KEY制約の確認
    testConstraint("FOREIGN KEY制約", "FOREIGN KEY constraint failed", () => {
        db.prepare(`
            INSERT INTO followup_histories (
                visitor_id,
                contact_date,
                contact_method,
                staff_name,
                content
            ) VALUES (?, ?, ?, ?, ?)
        `).run(99999, "2026-11-30", "電話", "佐藤", "テスト");
    });

} finally {
    db.exec("ROLLBACK");
    db.close();
}