const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");
const {
    createTestDatabase
} = require("./helpers/createTestDatabase");

async function runTests() {
    const db = createTestDatabase();
    let server;

    try {
        const app = createApp(db);

        server = app.listen(0, "127.0.0.1");
        await once(server, "listening");

        const baseUrl =
            `http://127.0.0.1:${server.address().port}/api/visitors`;

        // APIへリクエストを送信する
        async function request(method, path, data) {
            const options = { method };

            if (data !== undefined) {
                options.headers = {
                    "Content-Type": "application/json"
                };

                options.body = JSON.stringify(data);
            }

            const response = await fetch(
                `${baseUrl}${path}`,
                options
            );

            return {
                status: response.status,
                body: await response.json()
            };
        }

        // 全5テーブルの状態を取得する
        function getDatabaseSnapshot() {
            const tables = [
                "visitors",
                "visitor_certificates",
                "surveys",
                "survey_employment_types",
                "followup_histories"
            ];

            return Object.fromEntries(
                tables.map(table => [
                    table,
                    db.prepare(`
                        SELECT *
                        FROM ${table}
                        ORDER BY id
                    `).all()
                ])
            );
        }

        // 指定した見学者の関連行、または対象外の行を抽出する
        function filterVisitorRows(
            snapshot,
            fixture,
            includeTarget = true
        ) {
            const { id, surveyId } = fixture;

            const byVisitorId = row =>
                (row.visitor_id === id) === includeTarget;

            return {
                visitors: snapshot.visitors.filter(
                    row => (row.id === id) === includeTarget
                ),

                visitor_certificates:
                    snapshot.visitor_certificates.filter(
                        byVisitorId
                    ),

                surveys: snapshot.surveys.filter(
                    byVisitorId
                ),

                survey_employment_types:
                    snapshot.survey_employment_types.filter(
                        row =>
                            (row.survey_id === surveyId)
                            === includeTarget
                    ),

                followup_histories:
                    snapshot.followup_histories.filter(
                        byVisitorId
                    )
            };
        }

        // 削除対象の全関連行がなくなったことを確認する
        function assertDeleted(fixture) {
            const rows = filterVisitorRows(
                getDatabaseSnapshot(),
                fixture
            );

            for (const [table, records] of Object.entries(rows)) {
                assert.equal(records.length, 0, table);
            }
        }

        // 正常削除のレスポンスを検証する
        async function assertDeleteSuccess(id) {
            const result = await request(
                "DELETE",
                `/${id}`
            );

            assert.equal(result.status, 200);

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    id,
                    message: "見学者情報を削除しました。"
                }
            });

            assert.equal(db.isTransaction, false);
        }

        // エラーレスポンスとDB不変を検証する
        async function assertRejected(
            method,
            id,
            expectedStatus,
            expectedCode,
            expectedField
        ) {
            const before = getDatabaseSnapshot();

            const result = await request(
                method,
                `/${id}`
            );

            assert.equal(result.status, expectedStatus);
            assert.equal(result.body.success, false);
            assert.equal(result.body.error.code, expectedCode);

            if (expectedField !== undefined) {
                assert.ok(
                    Object.hasOwn(
                        result.body.error.field_errors,
                        expectedField
                    )
                );
            }

            assert.deepEqual(
                getDatabaseSnapshot(),
                before
            );

            assert.equal(db.isTransaction, false);
        }

        // テスト用の見学者と関連データを登録する
        async function createVisitorFixture(
            label,
            withRelated = false
        ) {
            const created = await request("POST", "", {
                name: `削除テスト利用者${label}`,
                actual_visit_date: "2026-12-01",
                staff_name: "テスト担当者",
                certificates: withRelated
                    ? [
                        {
                            certificate_type: "身体障害者手帳",
                            certificate_grade: "3級"
                        },
                        {
                            certificate_type: "療育手帳",
                            certificate_grade: "B"
                        }
                    ]
                    : []
            });

            assert.equal(created.status, 201);

            const id = created.body.data.id;
            let surveyId = null;

            if (withRelated) {
                // アンケートを登録する
                const surveyResult = db.prepare(`
                    INSERT INTO surveys (
                        visitor_id,
                        response_date
                    )
                    VALUES (?, ?)
                `).run(id, "2026-12-02");

                surveyId = surveyResult.lastInsertRowid;

                // 希望雇用形態を2件登録する
                const insertEmployment = db.prepare(`
                    INSERT INTO survey_employment_types (
                        survey_id,
                        employment_type
                    )
                    VALUES (?, ?)
                `);

                insertEmployment.run(surveyId, "正社員");
                insertEmployment.run(surveyId, "契約社員");

                // 追客履歴を2件登録する
                const insertHistory = db.prepare(`
                    INSERT INTO followup_histories (
                        visitor_id,
                        contact_date,
                        contact_method,
                        content
                    )
                    VALUES (?, ?, ?, ?)
                `);

                insertHistory.run(
                    id,
                    "2026-12-03",
                    "電話",
                    "追客テスト1"
                );

                insertHistory.run(
                    id,
                    "2026-12-04",
                    "メール",
                    "追客テスト2"
                );
            }

            return { id, surveyId };
        }

        // ===== テスト環境の準備 =====

        assert.equal(
            db.prepare("PRAGMA foreign_keys")
                .get().foreign_keys,
            1
        );

        const visitorA = await createVisitorFixture("A");
        const visitorB = await createVisitorFixture("B", true);
        const visitorC = await createVisitorFixture("C", true);
        const visitorD = await createVisitorFixture("D", true);

        const initialSnapshot = getDatabaseSnapshot();

        assert.equal(initialSnapshot.visitors.length, 4);
        assert.equal(initialSnapshot.visitor_certificates.length, 6);
        assert.equal(initialSnapshot.surveys.length, 3);
        assert.equal(initialSnapshot.survey_employment_types.length, 6);
        assert.equal(initialSnapshot.followup_histories.length, 6);

        // 各見学者の関連データが正しく準備されていること
        for (const fixture of [
            visitorA,
            visitorB,
            visitorC,
            visitorD
        ]) {
            const rows = filterVisitorRows(
                initialSnapshot,
                fixture
            );

            const counts = Object.values(rows)
                .map(records => records.length);

            const expected = fixture.surveyId === null
                ? [1, 0, 0, 0, 0]
                : [1, 2, 1, 2, 2];

            assert.deepEqual(counts, expected);
        }

        console.log("OK: テスト環境の準備");

        // ===== A：正常系 =====

        // A-01：関連データなしの正常削除
        {
            const before = getDatabaseSnapshot();

            await assertDeleteSuccess(visitorA.id);

            assertDeleted(visitorA);

            assert.deepEqual(
                getDatabaseSnapshot(),
                filterVisitorRows(before, visitorA, false)
            );

            console.log("OK: A-01 関連データなしの正常削除");
        }

        // A-02の削除前データをC-01でも使用する
        const beforeCascade = getDatabaseSnapshot();

        // A-02：全関連データの連鎖削除
        {
            await assertDeleteSuccess(visitorB.id);

            assertDeleted(visitorB);

            console.log("OK: A-02 全関連データの連鎖削除");
        }

        // ===== B：入力検証・存在確認 =====

        // B-01：不正なID
        {
            const invalidIds = [
                "abc",
                "0",
                "-1",
                "1.5",
                "9007199254740992"
            ];

            for (const id of invalidIds) {
                await assertRejected(
                    "DELETE",
                    id,
                    400,
                    "VALIDATION_ERROR",
                    "id"
                );
            }

            console.log("OK: B-01 不正なID");
        }

        // B-02：存在しないID
        {
            const missingId = 999999;

            const visitor = db.prepare(`
                SELECT id
                FROM visitors
                WHERE id = ?
            `).get(missingId);

            assert.equal(visitor, undefined);

            await assertRejected(
                "DELETE",
                missingId,
                404,
                "NOT_FOUND"
            );

            console.log("OK: B-02 存在しないID");
        }

        // ===== C：データ保全・削除後の動作 =====

        // C-01：他の見学者・関連データの保全
        {
            const expected = filterVisitorRows(
                beforeCascade,
                visitorB,
                false
            );

            assert.deepEqual(
                getDatabaseSnapshot(),
                expected
            );

            console.log("OK: C-01 他の見学者・関連データの保全");
        }

        // C-02：削除後の詳細取得
        {
            await assertRejected(
                "GET",
                visitorB.id,
                404,
                "NOT_FOUND"
            );

            console.log("OK: C-02 削除後の詳細取得");
        }

        // C-03：削除後の再削除
        {
            await assertRejected(
                "DELETE",
                visitorB.id,
                404,
                "NOT_FOUND"
            );

            console.log("OK: C-03 削除後の再削除");
        }

        // ===== D：原子性・正常復帰・DB整合性 =====

        // D-01：強制エラー時の原子性
        {
            const before = getDatabaseSnapshot();

            // 関連データの削除途中で強制エラーを発生させる
            db.exec(`
                CREATE TEMP TRIGGER test_delete_cascade_failure
                AFTER DELETE ON survey_employment_types
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'テスト用強制エラー'
                    );
                END;
            `);

            try {
                const result = await request(
                    "DELETE",
                    `/${visitorD.id}`
                );

                assert.equal(result.status, 500);

                assert.deepEqual(result.body, {
                    success: false,
                    error: {
                        code: "INTERNAL_ERROR",
                        message: "サーバー内部エラーが発生しました。"
                    }
                });

                // 削除前の状態がすべて維持されていること
                assert.deepEqual(
                    getDatabaseSnapshot(),
                    before
                );

                assert.equal(db.isTransaction, false);

            } finally {
                // テスト専用トリガーを必ず削除する
                db.exec(`
                    DROP TRIGGER IF EXISTS
                    temp.test_delete_cascade_failure;
                `);
            }

            console.log("OK: D-01 強制エラー時の原子性");
        }

        // D-02：エラー発生後の正常復帰
        {
            const trigger = db.prepare(`
                SELECT name
                FROM sqlite_temp_master
                WHERE type = 'trigger'
                    AND name = ?
            `).get("test_delete_cascade_failure");

            assert.equal(trigger, undefined);

            const before = getDatabaseSnapshot();

            await assertDeleteSuccess(visitorD.id);

            assertDeleted(visitorD);

            assert.deepEqual(
                getDatabaseSnapshot(),
                filterVisitorRows(before, visitorD, false)
            );

            console.log("OK: D-02 エラー発生後の正常復帰");
        }

        // D-03：DB整合性・外部キー確認
        {
            const after = getDatabaseSnapshot();

            // 保全対象の見学者Cだけが残っていること
            assert.deepEqual(
                after,
                filterVisitorRows(initialSnapshot, visitorC)
            );

            assert.equal(after.visitors.length, 1);
            assert.equal(after.visitor_certificates.length, 2);
            assert.equal(after.surveys.length, 1);
            assert.equal(after.survey_employment_types.length, 2);
            assert.equal(after.followup_histories.length, 2);

            // 外部キー制約の有効化確認
            const foreignKeys = db.prepare(`
                PRAGMA foreign_keys
            `).get();

            assert.equal(foreignKeys.foreign_keys, 1);

            // 外部キー違反の確認
            const violations = db.prepare(`
                PRAGMA foreign_key_check
            `).all();

            assert.equal(violations.length, 0);

            // DBの整合性確認
            const integrity = db.prepare(`
                PRAGMA integrity_check
            `).all();

            assert.equal(integrity.length, 1);
            assert.equal(integrity[0].integrity_check, "ok");

            assert.equal(db.isTransaction, false);

            console.log("OK: D-03 DB整合性・外部キー確認");
        }

        console.log("見学者削除APIの全機能テストに成功しました。");

    } finally {
        try {
            if (server?.listening) {
                await new Promise((resolve, reject) => {
                    server.close(error => {
                        if (error) {
                            reject(error);
                        } else {
                            resolve();
                        }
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