const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");
const {
    createTestDatabase
} = require("./helpers/createTestDatabase");
const { getTodayJst } = require("../src/utils/date");

// 希望雇用形態の定義順
const employmentTypes = [
    "正社員",
    "契約社員",
    "派遣社員",
    "パート/アルバイト"
];

// 任意項目と文字数上限
const textLimits = {
    desired_income: 100,
    desired_occupation: 200,
    desired_work_location: 200,
    current_concerns: 500,
    referral_source: 200,
    comments: 1000
};

// 基準日から指定日数だけ移動した日付を取得する
function shiftDate(date, days) {
    const value = new Date(`${date}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() + days);

    return value.toISOString().slice(0, 10);
}

async function runTests() {
    const db = createTestDatabase();
    let server;
    let passed = 0;

    try {
        const app = createApp(db);

        server = app.listen(0, "127.0.0.1");
        await once(server, "listening");

        const baseUrl =
            `http://127.0.0.1:${server.address().port}/api/visitors`;

        const today = getTodayJst();
        const visitDate = shiftDate(today, -20);
        const responseDate = shiftDate(visitDate, 1);
        const updatedDate = shiftDate(visitDate, 2);
        const tomorrow = shiftDate(today, 1);

        // 全項目を含む基本リクエスト
        const baseData = {
            response_date: responseDate,
            desired_income: "月給20万円",
            desired_occupation: "事務職",
            employment_types: [...employmentTypes].reverse(),
            desired_work_location: "大阪市内",
            current_concerns: "通勤について相談したい",
            referral_source: "知人からの紹介",
            comments: "アンケートテスト"
        };

        const emptyTextFields = Object.fromEntries(
            Object.keys(textLimits).map(key => [key, null])
        );

        const surveyPath = id => `/${id}/survey`;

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

        // 指定された見学者のアンケートを取得する
        function getSurvey(visitorId) {
            return db.prepare(`
                SELECT *
                FROM surveys
                WHERE visitor_id = ?
            `).get(visitorId);
        }

        // 希望雇用形態を取得する
        function getEmploymentTypes(surveyId) {
            return db.prepare(`
                SELECT employment_type
                FROM survey_employment_types
                WHERE survey_id = ?
            `).all(surveyId)
                .map(row => row.employment_type);
        }

        // 指定されたアンケート以外のデータを抽出する
        function excludeSurvey(snapshot, surveyId) {
            return {
                ...snapshot,
                surveys: snapshot.surveys.filter(
                    row => row.id !== surveyId
                ),
                survey_employment_types:
                    snapshot.survey_employment_types.filter(
                        row => row.survey_id !== surveyId
                    )
            };
        }

        // テストグループの実行と成功件数の集計
        async function test(label, callback) {
            await callback();

            passed++;
            console.log(`OK: ${label}`);
        }

        // テスト用見学者を登録する
        async function createVisitor(label) {
            const result = await request("POST", "", {
                name: `アンケートテスト利用者${label}`,
                actual_visit_date: visitDate,
                staff_name: "テスト担当者",
                certificates: [
                    {
                        certificate_type: "身体障害者手帳"
                    }
                ]
            });

            assert.equal(result.status, 201);

            return result.body.data.id;
        }

        // アンケートの保存内容を検証する
        function assertSaved(visitorId, expected) {
            const saved = getSurvey(visitorId);

            assert.ok(saved);
            assert.equal(saved.visitor_id, visitorId);

            assert.equal(
                saved.response_date,
                expected.response_date
            );

            for (const field of Object.keys(textLimits)) {
                assert.equal(
                    saved[field],
                    expected[field] ?? null,
                    field
                );
            }

            assert.deepEqual(
                getEmploymentTypes(saved.id).sort(),
                [...expected.employment_types].sort()
            );

            return saved;
        }

        // 登録・更新の正常レスポンスを検証する
        async function assertSuccess(
            method,
            visitorId,
            data,
            expected = data
        ) {
            const result = await request(
                method,
                surveyPath(visitorId),
                data
            );

            const isCreate = method === "POST";

            assert.equal(
                result.status,
                isCreate ? 201 : 200
            );

            const saved = assertSaved(
                visitorId,
                expected
            );

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    id: saved.id,
                    visitor_id: visitorId,
                    message: isCreate
                        ? "アンケートを登録しました。"
                        : "アンケートを更新しました。"
                }
            });

            assert.equal(db.isTransaction, false);

            return saved;
        }

        // エラーレスポンスとDB不変を検証する
        async function assertRejected(
            method,
            path,
            data,
            expectedStatus,
            expectedCode,
            expectedField
        ) {
            const before = getDatabaseSnapshot();

            const result = await request(
                method,
                path,
                data
            );

            assert.equal(result.status, expectedStatus);
            assert.equal(result.body.success, false);
            assert.equal(
                result.body.error.code,
                expectedCode
            );

            if (expectedField !== undefined) {
                assert.ok(
                    Object.hasOwn(
                        result.body.error.field_errors,
                        expectedField
                    ),
                    expectedField
                );
            }

            if (expectedStatus === 500) {
                assert.deepEqual(result.body, {
                    success: false,
                    error: {
                        code: "INTERNAL_ERROR",
                        message: "サーバー内部エラーが発生しました。"
                    }
                });
            }

            assert.deepEqual(
                getDatabaseSnapshot(),
                before
            );

            assert.equal(db.isTransaction, false);
        }

        // 詳細取得APIへの反映を検証する
        async function assertDetail(visitorId) {
            const result = await request(
                "GET",
                `/${visitorId}`
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);

            const saved = getSurvey(visitorId);
            const types = getEmploymentTypes(saved.id);

            assert.deepEqual(
                result.body.data.survey,
                {
                    ...saved,
                    employment_types:
                        employmentTypes.filter(
                            type => types.includes(type)
                        )
                }
            );

            assert.equal(
                new Date(saved.created_at).toISOString(),
                saved.created_at
            );

            assert.equal(
                new Date(saved.updated_at).toISOString(),
                saved.updated_at
            );
        }

        // 子レコードの登録途中で強制エラーを発生させる
        async function assertForcedFailure(
            method,
            visitorId,
            data
        ) {
            db.exec(`
                CREATE TEMP TRIGGER test_survey_insert_failure
                BEFORE INSERT ON survey_employment_types
                WHEN NEW.employment_type = '派遣社員'
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'テスト用強制エラー'
                    );
                END;
            `);

            try {
                await assertRejected(
                    method,
                    surveyPath(visitorId),
                    data,
                    500,
                    "INTERNAL_ERROR"
                );
            } finally {
                db.exec(`
                    DROP TRIGGER IF EXISTS
                    temp.test_survey_insert_failure;
                `);
            }

            const trigger = db.prepare(`
                SELECT name
                FROM sqlite_temp_master
                WHERE type = 'trigger'
                    AND name = ?
            `).get("test_survey_insert_failure");

            assert.equal(trigger, undefined);
        }

        // ===== テスト環境の準備 =====

        assert.equal(
            db.prepare("PRAGMA foreign_keys")
                .get().foreign_keys,
            1
        );

        // 見学者IDとアンケートIDが異なる状態を作る
        const boundaryVisitorId = await createVisitor("境界値");
        const minimalVisitorId = await createVisitor("最小登録");
        const targetVisitorId = await createVisitor("全項目");
        const rollbackVisitorId = await createVisitor("復元");

        // 更新対象に関連する追客履歴を準備する
        db.prepare(`
            INSERT INTO followup_histories (
                visitor_id,
                contact_date,
                contact_method,
                content
            )
            VALUES (?, ?, ?, ?)
        `).run(
            targetVisitorId,
            responseDate,
            "電話",
            "保全確認用の追客履歴"
        );

        assert.equal(
            getDatabaseSnapshot().visitors.length,
            4
        );

        assert.equal(
            getDatabaseSnapshot().surveys.length,
            0
        );

        console.log("OK: テスト環境の準備");

        // ===== A：登録・存在確認 =====

        // A-01：最小必須項目での登録
        await test("A-01 最小必須項目での登録", async () => {
            const saved = await assertSuccess(
                "POST",
                minimalVisitorId,
                {
                    response_date: visitDate,
                    employment_types: []
                }
            );

            assert.notEqual(saved.id, minimalVisitorId);

            assert.equal(
                saved.created_at,
                saved.updated_at
            );
        });

        // A-02：全項目・全4雇用形態の登録
        await test("A-02 全項目・全4雇用形態の登録", async () => {
            const saved = await assertSuccess(
                "POST",
                targetVisitorId,
                baseData
            );

            assert.notEqual(saved.id, targetVisitorId);

            assert.equal(
                saved.created_at,
                saved.updated_at
            );

            assert.equal(
                getEmploymentTypes(saved.id).length,
                4
            );

            await assertDetail(targetVisitorId);
        });

        // A-03：登録済みアンケートへのPOST
        await test("A-03 登録済みアンケートへのPOST", async () => {
            await assertRejected(
                "POST",
                surveyPath(targetVisitorId),
                baseData,
                409,
                "SURVEY_ALREADY_EXISTS"
            );
        });

        // A-04：見学者不存在
        await test("A-04 見学者不存在", async () => {
            for (const method of ["POST", "PUT"]) {
                await assertRejected(
                    method,
                    surveyPath(999999),
                    baseData,
                    404,
                    "NOT_FOUND"
                );
            }
        });

        // A-05：不正な見学者ID
        await test("A-05 不正な見学者ID", async () => {
            for (const method of ["POST", "PUT"]) {
                for (const id of ["0", "abc"]) {
                    await assertRejected(
                        method,
                        surveyPath(id),
                        baseData,
                        400,
                        "VALIDATION_ERROR",
                        "id"
                    );
                }
            }
        });

        // ===== B：入力検証 =====

        // B-01：リクエスト形式・未定義キー
        await test("B-01 リクエスト形式・未定義キー", async () => {
            await assertRejected(
                "POST",
                surveyPath(rollbackVisitorId),
                [],
                400,
                "VALIDATION_ERROR",
                "body"
            );

            const forbiddenKeys = [
                "id",
                "visitor_id",
                "created_at",
                "updated_at",
                "unknown_field"
            ];

            for (const field of forbiddenKeys) {
                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    {
                        ...baseData,
                        [field]: "不正な指定"
                    },
                    400,
                    "VALIDATION_ERROR",
                    field
                );
            }

            await assertRejected(
                "PUT",
                surveyPath(targetVisitorId),
                {
                    ...baseData,
                    unknown_field: true
                },
                400,
                "VALIDATION_ERROR",
                "unknown_field"
            );
        });

        // B-02：POST・PUTの必須キー不足
        await test("B-02 POST・PUTの必須キー不足", async () => {
            for (const field of [
                "response_date",
                "employment_types"
            ]) {
                const data = { ...baseData };
                delete data[field];

                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    data,
                    400,
                    "VALIDATION_ERROR",
                    field
                );
            }

            for (const field of Object.keys(baseData)) {
                const data = { ...baseData };
                delete data[field];

                await assertRejected(
                    "PUT",
                    surveyPath(targetVisitorId),
                    data,
                    400,
                    "VALIDATION_ERROR",
                    field
                );
            }
        });

        // B-03：文字数・型・自由記述・正規化
        await test("B-03 文字数・型・自由記述・正規化", async () => {
            const maxLengthData = { ...baseData };

            // 各項目の上限値と上限超過を確認する
            for (const [field, limit] of Object.entries(textLimits)) {
                maxLengthData[field] = "あ".repeat(limit);

                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    {
                        ...baseData,
                        [field]: "あ".repeat(limit + 1)
                    },
                    400,
                    "VALIDATION_ERROR",
                    field
                );
            }

            await assertSuccess(
                "PUT",
                minimalVisitorId,
                maxLengthData
            );

            // 数値型・NUL文字を拒否する
            for (const value of [123, "\0"]) {
                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    {
                        ...baseData,
                        desired_income: value
                    },
                    400,
                    "VALIDATION_ERROR",
                    "desired_income"
                );
            }

            await assertRejected(
                "PUT",
                surveyPath(targetVisitorId),
                {
                    ...baseData,
                    comments: 123
                },
                400,
                "VALIDATION_ERROR",
                "comments"
            );

            // 自由記述と空白の正規化を確認する
            const data = {
                ...baseData,
                desired_income: "  時給1,200円  ",
                desired_occupation: "   ",
                referral_source: "  地域の相談会で知った  ",
                comments: null,
                employment_types: [" 正社員 "]
            };

            await assertSuccess(
                "PUT",
                minimalVisitorId,
                data,
                {
                    ...data,
                    desired_income: "時給1,200円",
                    desired_occupation: null,
                    referral_source: "地域の相談会で知った",
                    employment_types: ["正社員"]
                }
            );
        });

        // B-04：回答日の境界値・不正日付
        await test("B-04 回答日の境界値・不正日付", async () => {
            const invalidDates = [
                shiftDate(visitDate, -1),
                tomorrow,
                "2026-02-30",
                null,
                ""
            ];

            for (const method of ["POST", "PUT"]) {
                const visitorId = method === "POST"
                    ? rollbackVisitorId
                    : targetVisitorId;

                for (const date of invalidDates) {
                    await assertRejected(
                        method,
                        surveyPath(visitorId),
                        {
                            ...baseData,
                            response_date: date
                        },
                        400,
                        "VALIDATION_ERROR",
                        "response_date"
                    );
                }
            }

            // POSTで当日を許可する
            await assertSuccess(
                "POST",
                boundaryVisitorId,
                {
                    response_date: today,
                    employment_types: []
                }
            );

            // PUTで見学日・当日の両端を許可する
            for (const date of [visitDate, today]) {
                await assertSuccess(
                    "PUT",
                    minimalVisitorId,
                    {
                        ...baseData,
                        response_date: date,
                        employment_types: [
                            "パート/アルバイト",
                            "正社員"
                        ]
                    }
                );
            }
        });

        // B-05：雇用形態の配列形式・件数
        await test("B-05 雇用形態の配列形式・件数", async () => {
            const invalidArrays = [
                null,
                "正社員",
                {},
                [...employmentTypes, "正社員"]
            ];

            for (const value of invalidArrays) {
                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    {
                        ...baseData,
                        employment_types: value
                    },
                    400,
                    "VALIDATION_ERROR",
                    "employment_types"
                );
            }

            await assertRejected(
                "PUT",
                surveyPath(targetVisitorId),
                {
                    ...baseData,
                    employment_types: null
                },
                400,
                "VALIDATION_ERROR",
                "employment_types"
            );
        });

        // B-06：雇用形態の不正値・重複
        await test("B-06 雇用形態の不正値・重複", async () => {
            const invalidValues = [
                "その他",
                null,
                123,
                "",
                "   "
            ];

            for (const value of invalidValues) {
                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    {
                        ...baseData,
                        employment_types: ["正社員", value]
                    },
                    400,
                    "VALIDATION_ERROR",
                    "employment_types[1]"
                );
            }

            const duplicateCases = [
                ["正社員", "正社員"],
                ["正社員", " 正社員 "]
            ];

            for (const types of duplicateCases) {
                await assertRejected(
                    "POST",
                    surveyPath(rollbackVisitorId),
                    {
                        ...baseData,
                        employment_types: types
                    },
                    400,
                    "VALIDATION_ERROR",
                    "employment_types"
                );
            }

            await assertRejected(
                "PUT",
                surveyPath(targetVisitorId),
                {
                    ...baseData,
                    employment_types: ["契約社員", "契約社員"]
                },
                400,
                "VALIDATION_ERROR",
                "employment_types"
            );
        });

        // ===== C：更新・取得連携 =====

        // C-01：未登録アンケートへのPUT
        await test("C-01 未登録アンケートへのPUT", async () => {
            assert.equal(
                getSurvey(rollbackVisitorId),
                undefined
            );

            await assertRejected(
                "PUT",
                surveyPath(rollbackVisitorId),
                baseData,
                404,
                "NOT_FOUND"
            );
        });

        const updatedData = {
            response_date: updatedDate,
            desired_income: "月給25万円",
            desired_occupation: "Webエンジニア",
            employment_types: [
                "パート/アルバイト",
                "契約社員"
            ],
            desired_work_location: "自宅",
            current_concerns: "勤務時間について相談したい",
            referral_source: "地域の相談会",
            comments: "更新後のアンケート"
        };

        const targetSurveyId =
            getSurvey(targetVisitorId).id;

        // 更新日時の変化を確実に検証するための初期値
        const oldTimestamp =
            `${visitDate}T00:00:00.000Z`;

        db.prepare(`
            UPDATE surveys
            SET updated_at = ?
            WHERE id = ?
        `).run(oldTimestamp, targetSurveyId);

        const beforeUpdate = getDatabaseSnapshot();

        // C-02：全項目更新・雇用形態の全置換
        await test("C-02 全項目更新・雇用形態の全置換", async () => {
            const before = getSurvey(targetVisitorId);

            const beforeTime = Date.now();

            const saved = await assertSuccess(
                "PUT",
                targetVisitorId,
                updatedData
            );

            const afterTime = Date.now();

            assert.equal(saved.id, before.id);
            assert.equal(saved.visitor_id, before.visitor_id);
            assert.equal(saved.created_at, before.created_at);

            assert.notEqual(
                saved.updated_at,
                oldTimestamp
            );

            const updatedTime = Date.parse(saved.updated_at);

            assert.ok(updatedTime >= beforeTime);
            assert.ok(updatedTime <= afterTime);

            assert.equal(
                getEmploymentTypes(saved.id).length,
                2
            );

            await assertDetail(targetVisitorId);
        });

        const clearedData = {
            ...updatedData,
            ...emptyTextFields
        };

        // C-03：任意項目のnull解除
        await test("C-03 任意項目のnull解除", async () => {
            const saved = await assertSuccess(
                "PUT",
                targetVisitorId,
                clearedData
            );

            for (const field of Object.keys(textLimits)) {
                assert.equal(saved[field], null, field);
            }
        });

        // C-04：空配列による雇用形態全解除
        await test("C-04 空配列による雇用形態全解除", async () => {
            assert.equal(
                getEmploymentTypes(targetSurveyId).length,
                2
            );

            await assertSuccess(
                "PUT",
                targetVisitorId,
                {
                    ...clearedData,
                    employment_types: []
                }
            );

            assert.equal(
                getEmploymentTypes(targetSurveyId).length,
                0
            );
        });

        // C-05：詳細取得APIへの反映
        await test("C-05 詳細取得APIへの反映", async () => {
            await assertDetail(targetVisitorId);
            await assertDetail(minimalVisitorId);
            await assertDetail(boundaryVisitorId);

            const result = await request(
                "GET",
                `/${minimalVisitorId}`
            );

            assert.deepEqual(
                result.body.data.survey.employment_types,
                ["正社員", "パート/アルバイト"]
            );

            const unregistered = await request(
                "GET",
                `/${rollbackVisitorId}`
            );

            assert.equal(unregistered.status, 200);
            assert.equal(
                unregistered.body.data.survey,
                null
            );
        });

        // ===== D：DB保全・トランザクション =====

        // D-01：他の見学者・関連データの保全
        await test("D-01 他の見学者・関連データの保全", async () => {
            const after = getDatabaseSnapshot();

            assert.deepEqual(
                excludeSurvey(after, targetSurveyId),
                excludeSurvey(beforeUpdate, targetSurveyId)
            );
        });

        const rollbackCreateData = {
            ...baseData,
            comments: "ロールバック登録検証",
            employment_types: [
                "正社員",
                "派遣社員"
            ]
        };

        // D-02：POST途中の強制エラー
        await test("D-02 POST途中の強制エラー", async () => {
            assert.equal(
                getSurvey(rollbackVisitorId),
                undefined
            );

            await assertForcedFailure(
                "POST",
                rollbackVisitorId,
                rollbackCreateData
            );

            assert.equal(
                getSurvey(rollbackVisitorId),
                undefined
            );
        });

        // D-03：POSTエラー後の正常復帰
        await test("D-03 POSTエラー後の正常復帰", async () => {
            const before = getDatabaseSnapshot();

            const saved = await assertSuccess(
                "POST",
                rollbackVisitorId,
                rollbackCreateData
            );

            assert.deepEqual(
                excludeSurvey(
                    getDatabaseSnapshot(),
                    saved.id
                ),
                before
            );
        });

        const rollbackUpdateData = {
            ...updatedData,
            comments: "ロールバック更新検証",
            employment_types: [
                "契約社員",
                "派遣社員"
            ]
        };

        // D-04：PUT途中の強制エラー
        await test("D-04 PUT途中の強制エラー", async () => {
            const before = getSurvey(rollbackVisitorId);

            const oldTypes =
                getEmploymentTypes(before.id).sort();

            assert.equal(oldTypes.length, 2);

            await assertForcedFailure(
                "PUT",
                rollbackVisitorId,
                rollbackUpdateData
            );

            assert.deepEqual(
                getSurvey(rollbackVisitorId),
                before
            );

            assert.deepEqual(
                getEmploymentTypes(before.id).sort(),
                oldTypes
            );
        });

        // D-05：PUTエラー後の正常復帰
        await test("D-05 PUTエラー後の正常復帰", async () => {
            const before = getDatabaseSnapshot();
            const oldSurvey = getSurvey(rollbackVisitorId);

            const saved = await assertSuccess(
                "PUT",
                rollbackVisitorId,
                rollbackUpdateData
            );

            assert.equal(saved.id, oldSurvey.id);

            assert.equal(
                saved.created_at,
                oldSurvey.created_at
            );

            assert.deepEqual(
                excludeSurvey(
                    getDatabaseSnapshot(),
                    saved.id
                ),
                excludeSurvey(before, saved.id)
            );

            await assertDetail(rollbackVisitorId);
        });

        // D-06：DB整合性・外部キー・既存APIとの整合
        await test(
            "D-06 DB整合性・外部キー・既存APIとの整合",
            async () => {
                // 新しいアンケートが見学日変更の制約に反映されること
                const detail = await request(
                    "GET",
                    `/${rollbackVisitorId}`
                );

                assert.equal(detail.status, 200);

                const {
                    id,
                    created_at,
                    updated_at,
                    ...visitorData
                } = detail.body.data.visitor;

                await assertRejected(
                    "PUT",
                    `/${rollbackVisitorId}`,
                    {
                        ...visitorData,
                        actual_visit_date:
                            shiftDate(updatedDate, 1)
                    },
                    409,
                    "VISIT_DATE_CONFLICT"
                );

                const snapshot = getDatabaseSnapshot();

                assert.equal(snapshot.visitors.length, 4);
                assert.equal(snapshot.visitor_certificates.length, 4);
                assert.equal(snapshot.surveys.length, 4);
                assert.equal(snapshot.survey_employment_types.length, 4);
                assert.equal(snapshot.followup_histories.length, 1);

                assert.equal(
                    db.prepare("PRAGMA foreign_keys")
                        .get().foreign_keys,
                    1
                );

                assert.equal(
                    db.prepare("PRAGMA foreign_key_check")
                        .all().length,
                    0
                );

                const integrity = db.prepare(
                    "PRAGMA integrity_check"
                ).all();

                assert.equal(integrity.length, 1);
                assert.equal(
                    integrity[0].integrity_check,
                    "ok"
                );

                assert.equal(db.isTransaction, false);
            }
        );

        // 予定した全テストが実行されたことを確認する
        assert.equal(passed, 22);

        console.log(`機能テスト成功: ${passed}/22`);
        console.log("アンケートAPIの全機能テストに成功しました。");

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
