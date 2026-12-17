const assert = require("node:assert/strict");
const { createTestDatabase } = require("./helpers/createTestDatabase");
const { createApp } = require("../app");

// 詳細取得APIのテスト用データを登録する
function insertTestData(db) {
    // 見学者基本情報
    const visitor = db.prepare(`
        INSERT INTO visitors (
            name, name_kana, actual_visit_date, staff_name,
            created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?)
    `);

    visitor.run(
        "山田太郎", "ヤマダタロウ", "2026-12-01", "佐藤",
        "2026-12-01 01:00:00", "2026-12-01T02:00:00.000Z"
    );
    visitor.run(
        "鈴木花子", null, "2026-12-02", "田中",
        "2026-12-02 01:00:00", "2026-12-02 01:00:00"
    );
    visitor.run(
        "山田次郎", "ヤマダジロウ", "2026-12-03", "佐藤",
        "2026-12-03 01:00:00", "2026-12-03 01:00:00"
    );

    // 手帳情報（定義順とは異なる順番で登録する）
    const certificate = db.prepare(`
        INSERT INTO visitor_certificates (
            visitor_id, certificate_type,
            certificate_grade, certificate_acquired_month
        )
        VALUES (?, ?, ?, ?)
    `);

    certificate.run(1, "精神障害者保健福祉手帳", "3級", "2023-06");
    certificate.run(1, "身体障害者手帳", "2級", "2020-04");
    certificate.run(1, "療育手帳", "B", null);
    certificate.run(3, "療育手帳", null, null);

    // アンケート情報
    const survey = db.prepare(`
        INSERT INTO surveys (
            visitor_id, response_date, desired_occupation
        )
        VALUES (?, ?, ?)
    `);

    survey.run(3, "2026-12-03", "軽作業");
    survey.run(1, "2026-12-01", "事務職");

    // 希望雇用形態（定義順とは異なる順番で登録する）
    const employment = db.prepare(`
        INSERT INTO survey_employment_types (
            survey_id, employment_type
        )
        VALUES (?, ?)
    `);

    employment.run(2, "派遣社員");
    employment.run(2, "パート/アルバイト");
    employment.run(2, "契約社員");
    employment.run(2, "正社員");

    // 追客履歴
    const history = db.prepare(`
        INSERT INTO followup_histories (
            visitor_id, contact_date, contact_method,
            created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?)
    `);

    history.run(1, null, "電話",
        "2026-12-05 09:00:00", "2026-12-05 09:00:00");
    history.run(1, "2026-12-02", "メール",
        "2026-12-02 10:00:00", "2026-12-02 10:00:00");
    history.run(1, "2026-12-04", "電話",
        "2026-12-04T08:00:00.000Z", "2026-12-04 08:00:00");
    history.run(1, "2026-12-04", "対面",
        "2026-12-04 09:00:00", "2026-12-04 09:00:00");
    history.run(1, "2026-12-04", "メール",
        "2026-12-04T09:00:00.000Z", "2026-12-04 09:00:00");
    history.run(3, "2026-12-05", "電話",
        "2026-12-05 10:00:00", "2026-12-05 10:00:00");
}

async function runTests() {
    const db = createTestDatabase();
    let server;

    try {
        insertTestData(db);

        // テスト用DBでアプリを生成する
        const app = createApp(db);

        // 空いているポートでサーバーを起動する
        await new Promise((resolve, reject) => {
            server = app.listen(0, "127.0.0.1", resolve);
            server.once("error", reject);
        });

        const baseUrl = `http://127.0.0.1:${server.address().port}`;

        // 詳細取得APIへの共通リクエスト処理
        async function request(id) {
            const response = await fetch(
                `${baseUrl}/api/visitors/${id}`
            );

            return {
                status: response.status,
                body: await response.json()
            };
        }

        // 詳細取得の基本動作を確認する
        const result = await request(1);

        assert.equal(result.status, 200);
        assert.equal(result.body.success, true);
        assert.equal(result.body.data.visitor.id, 1);
        assert.equal(result.body.data.visitor.name, "山田太郎");

        console.log("OK: 詳細取得の基本動作");

        const { visitor, survey, followup_histories } = result.body.data;

        // レスポンスの構造を検証する
        assert.deepEqual(
            Object.keys(result.body.data).sort(),
            ["visitor", "survey", "followup_histories"].sort()
        );

        console.log("OK: レスポンス構造");

        // 見学者情報の取得項目を検証する
        const visitorKeys = [
            "id", "name", "name_kana", "gender",
            "birth_date", "address", "phone", "email",
            "disability_name", "medication", "seizure",
            "disability_history", "actual_visit_date",
            "staff_name", "next_followup_date", "remarks",
            "created_at", "updated_at", "certificates"
        ];

        assert.deepEqual(
            Object.keys(visitor).sort(),
            visitorKeys.sort()
        );

        assert.equal(visitor.address, null);

        console.log("OK: 見学者情報の取得項目・NULL値");

        // 手帳情報の内容と定義順を検証する
        assert.deepEqual(visitor.certificates, [
            {
                certificate_type: "身体障害者手帳",
                certificate_grade: "2級",
                certificate_acquired_month: "2020-04"
            },
            {
                certificate_type: "療育手帳",
                certificate_grade: "B",
                certificate_acquired_month: null
            },
            {
                certificate_type: "精神障害者保健福祉手帳",
                certificate_grade: "3級",
                certificate_acquired_month: "2023-06"
            }
        ]);

        console.log("OK: 手帳情報・定義順");

        // アンケートの関連付けを検証する
        assert.equal(survey.id, 2);
        assert.equal(survey.visitor_id, 1);
        assert.equal(survey.desired_occupation, "事務職");

        console.log("OK: アンケート情報");

        // 希望雇用形態の定義順を検証する
        assert.deepEqual(survey.employment_types, [
            "正社員",
            "契約社員",
            "派遣社員",
            "パート/アルバイト"
        ]);

        console.log("OK: 希望雇用形態・定義順");

        // 追客履歴の並び順と関連付けを検証する
        assert.deepEqual(
            followup_histories.map(history => history.id),
            [5, 4, 3, 2, 1]
        );

        assert.ok(
            followup_histories.every(history => history.visitor_id === 1)
        );

        console.log("OK: 追客履歴・並び順");

        // 関連情報が未登録の場合を検証する
        const result2 = await request(2);

        assert.equal(result2.status, 200);
        assert.equal(result2.body.success, true);
        assert.equal(result2.body.data.visitor.id, 2);
        assert.deepEqual(result2.body.data.visitor.certificates, []);
        assert.equal(result2.body.data.survey, null);
        assert.deepEqual(result2.body.data.followup_histories, []);

        console.log("OK: 関連情報未登録");

        // 別の見学者の関連情報を検証する
        const result3 = await request(3);

        assert.equal(result3.status, 200);
        assert.equal(result3.body.success, true);

        const data3 = result3.body.data;

        assert.equal(data3.visitor.id, 3);
        assert.deepEqual(data3.visitor.certificates, [
            {
                certificate_type: "療育手帳",
                certificate_grade: null,
                certificate_acquired_month: null
            }
        ]);
        assert.equal(data3.survey.id, 1);
        assert.equal(data3.survey.visitor_id, 3);
        assert.deepEqual(data3.survey.employment_types, []);
        assert.deepEqual(
            data3.followup_histories.map(history => history.id),
            [6]
        );
        assert.equal(data3.followup_histories[0].visitor_id, 3);

        console.log("OK: 別の見学者・関連情報の分離");

        // アンケートの取得項目を検証する
        const surveyKeys = [
            "id", "visitor_id", "response_date",
            "desired_income", "desired_occupation",
            "desired_work_location", "current_concerns",
            "referral_source", "comments",
            "created_at", "updated_at", "employment_types"
        ];

        assert.deepEqual(
            Object.keys(survey).sort(),
            surveyKeys.sort()
        );

        console.log("OK: アンケートの取得項目");

        // 追客履歴の取得項目を検証する
        const historyKeys = [
            "id", "visitor_id", "contact_date",
            "contact_method", "staff_name", "content",
            "created_at", "updated_at"
        ].sort();

        for (const history of followup_histories) {
            assert.deepEqual(
                Object.keys(history).sort(),
                historyKeys
            );
        }

        console.log("OK: 追客履歴の取得項目");

        // 見学者情報の日時変換を検証する
        assert.equal(
            visitor.created_at,
            "2026-12-01T01:00:00.000Z"
        );
        assert.equal(
            visitor.updated_at,
            "2026-12-01T02:00:00.000Z"
        );

        console.log("OK: 見学者情報の日時変換");

        // アンケートの日時をDBの登録値と比較する
        const surveyDates = db.prepare(`
            SELECT created_at, updated_at
            FROM surveys
            WHERE id = ?
        `).get(2);

        assert.equal(
            survey.created_at,
            surveyDates.created_at.replace(" ", "T") + ".000Z"
        );
        assert.equal(
            survey.updated_at,
            surveyDates.updated_at.replace(" ", "T") + ".000Z"
        );

        console.log("OK: アンケートの日時変換");

        // 追客履歴の日時変換を検証する
        const expectedHistoryDates = [
            "2026-12-04T09:00:00.000Z",
            "2026-12-04T09:00:00.000Z",
            "2026-12-04T08:00:00.000Z",
            "2026-12-02T10:00:00.000Z",
            "2026-12-05T09:00:00.000Z"
        ];

        assert.deepEqual(
            followup_histories.map(history => history.created_at),
            expectedHistoryDates
        );
        assert.deepEqual(
            followup_histories.map(history => history.updated_at),
            expectedHistoryDates
        );

        console.log("OK: 追客履歴の日時変換");

        // 不正なIDに対するエラーレスポンスを検証する
        const invalidIds = [
            "0",
            "-1",
            "abc",
            "1.5",
            "01",
            "9007199254740992"
        ];

        for (const id of invalidIds) {
            const invalid = await request(id);

            assert.equal(invalid.status, 400);
            assert.equal(invalid.body.success, false);
            assert.equal(
                invalid.body.error.code,
                "VALIDATION_ERROR"
            );
            assert.equal(
                typeof invalid.body.error.field_errors.id,
                "string"
            );

            console.log(`OK: 不正なID (${id})`);
        }

        // 存在しない見学者IDを検証する
        const notFound = await request(999);

        assert.equal(notFound.status, 404);
        assert.equal(notFound.body.success, false);
        assert.equal(notFound.body.error.code, "NOT_FOUND");

        console.log("OK: 存在しない見学者ID");

        console.log("詳細取得APIの全テストに成功しました。");

    } finally {
        // テスト結果に関係なく接続を終了する
        try {
            if (server?.listening) {
                await new Promise((resolve, reject) => {
                    server.close(error => {
                        if (error) reject(error);
                        else resolve();
                    });
                });
            }
        } finally {
            db.close();
        }
    }
}

runTests().catch(error => {
    console.error(error);
    process.exitCode = 1;
});