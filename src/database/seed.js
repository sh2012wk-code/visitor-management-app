const db = require("./database");

const count = db.prepare(
    "SELECT COUNT(*) AS count FROM visitors"
).get().count;

if (count === 0) {
    const stmt = db.prepare(`
        INSERT INTO visitors (
            name,
            name_kana,
            scheduled_date,
            actual_visit_date,
            staff_name,
            visit_status,
            followup_status,
            next_followup_date,
            remarks
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
        "山田太郎",
        "ヤマダタロウ",
        "2026-11-25",
        "2026-11-25",
        "佐藤",
        "見学済",
        "対応中",
        "2026-12-01",
        "電話予定"
    );

    stmt.run(
        "田中花子",
        "タナカハナコ",
        "2026-11-26",
        "2026-11-26",
        "鈴木",
        "見学済",
        "未対応",
        "2026-12-03",
        null
    );

    console.log("テストデータの登録が完了しました。");
} else {
    console.log("既存データがあるため登録をスキップしました。");
}

const surveyStmt = db.prepare(`
    INSERT INTO surveys (
        visitor_id,
        response_date,
        satisfaction,
        usage_intention,
        desired_support,
        comments
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(visitor_id) DO NOTHING
`);

surveyStmt.run(
    1,
    "2026-11-25",
    "満足",
    "あり",
    "就職活動のサポート",
    "施設の説明が分かりやすかった。"
);

surveyStmt.run(
    2,
    "2026-11-26",
    "満足",
    "検討中",
    "職業訓練のサポート",
    "利用について検討したい。"
);

console.log("アンケート情報の登録処理が完了しました。");

const historyCount = db.prepare(
    "SELECT COUNT(*) AS count FROM followup_histories"
).get().count;

if (historyCount === 0) {
    const historyStmt = db.prepare(`
        INSERT INTO followup_histories (
            visitor_id,
            contact_date,
            contact_method,
            staff_name,
            content
        ) VALUES (?, ?, ?, ?, ?)
    `);

    historyStmt.run(
        1,
        "2026-11-26",
        "電話",
        "佐藤",
        "利用意向について確認した。"
    );

    historyStmt.run(
        1,
        "2026-11-28",
        "メール",
        "佐藤",
        "利用開始に関する資料を送付した。"
    );

    console.log("追客履歴の登録が完了しました。");
} else {
    console.log("既存の追客履歴があるため登録をスキップしました。");
}
db.close();