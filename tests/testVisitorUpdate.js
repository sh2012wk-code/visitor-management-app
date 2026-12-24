const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");
const {
    createTestDatabase
} = require("./helpers/createTestDatabase");

// 更新APIで使用する基本リクエストデータ
const baseData = {
    name: "更新テスト利用者",
    name_kana: "コウシンテストリヨウシャ",
    gender: "男性",
    birth_date: "1990-04-01",
    address: "テスト住所",
    phone: "000-0000-0000",
    email: "update@example.com",
    disability_name: "テスト障害名",
    medication: "有り",
    seizure: "無し",
    disability_history: "テスト障害経緯",
    actual_visit_date: "2026-12-01",
    staff_name: "テスト担当者",
    next_followup_date: "2026-12-25",
    remarks: "更新テスト用備考",
    certificates: []
};

async function runTests() {
    const db = createTestDatabase();
    let server;

    try {
        const app = createApp(db);

        server = app.listen(0, "127.0.0.1");
        await once(server, "listening");

        const baseUrl =
            `http://127.0.0.1:${server.address().port}/api/visitors`;

        // APIにJSONリクエストを送信する
        async function request(method, path, data) {
            const response = await fetch(
                `${baseUrl}${path}`,
                {
                    method,
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(data)
                }
            );

            return {
                status: response.status,
                body: await response.json()
            };
        }

        // DBから見学者の基本情報を取得する
        function getVisitor(id) {
            return db.prepare(`
                SELECT *
                FROM visitors
                WHERE id = ?
            `).get(id);
        }

        // DBから見学者の手帳情報を取得する
        function getCertificates(id) {
            return db.prepare(`
                SELECT
                    certificate_type,
                    certificate_grade,
                    certificate_acquired_month
                FROM visitor_certificates
                WHERE visitor_id = ?
                ORDER BY certificate_type
            `).all(id).map(row => ({ ...row }));
        }

        // DBの状態を保存して比較できるようにする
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

        // 更新拒否時のレスポンスとDBの状態を検証する
        async function assertRejectedUpdate(
            id,
            data,
            expectedStatus,
            expectedCode,
            expectedField
        ) {
            const before = getDatabaseSnapshot();

            const result = await request(
                "PUT",
                `/${id}`,
                data
            );

            assert.equal(result.status, expectedStatus);
            assert.equal(result.body.success, false);
            assert.equal(result.body.error.code, expectedCode);

            if (expectedField !== undefined) {
                const fieldErrors =
                    result.body.error.field_errors;

                // 期待する項目エラーキーだけが返されること
                assert.deepEqual(
                    Object.keys(fieldErrors),
                    [expectedField]
                );

                assert.equal(
                    typeof fieldErrors[expectedField],
                    "string"
                );
            }

            assert.deepEqual(
                getDatabaseSnapshot(),
                before
            );

            assert.equal(db.isTransaction, false);
        }

        // テスト対象の見学者を新規登録する
        const created = await request("POST", "", {
            name: "登録時テスト利用者",
            actual_visit_date: "2026-12-01",
            staff_name: "登録時担当者",
            certificates: [
                {
                    certificate_type: "身体障害者手帳"
                }
            ]
        });

        assert.equal(created.status, 201);

        const visitorId = created.body.data.id;
        const initialVisitor = getVisitor(visitorId);

        assert.ok(initialVisitor);
        assert.equal(getCertificates(visitorId).length, 1);

        console.log("OK: テスト環境の準備");

        // ===== A：正常系テスト =====

        // A-01：基本情報の全項目更新
        {
            // 更新日時の変化を確実に検証するための初期値
            const oldTimestamp = "2026-12-01T00:00:00.000Z";

            db.prepare(`
                UPDATE visitors
                SET updated_at = ?
                WHERE id = ?
            `).run(oldTimestamp, visitorId);

            const beforeTime = Date.now();

            const result = await request(
                "PUT",
                `/${visitorId}`,
                baseData
            );

            const afterTime = Date.now();

            assert.equal(result.status, 200);

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    id: visitorId,
                    message: "見学者情報を更新しました。"
                }
            });

            const updated = getVisitor(visitorId);

            // 基本情報15項目の保存内容を確認する
            const { certificates, ...expectedVisitor } = baseData;

            for (const [key, value] of Object.entries(expectedVisitor)) {
                assert.equal(updated[key], value, key);
            }

            assert.equal(updated.id, visitorId);
            assert.equal(
                updated.created_at,
                initialVisitor.created_at
            );

            assert.notEqual(updated.updated_at, oldTimestamp);

            const updatedTime = Date.parse(updated.updated_at);

            assert.ok(updatedTime >= beforeTime);
            assert.ok(updatedTime <= afterTime);

            console.log("OK: A-01 基本情報の全項目更新");
        }

        // A-02：任意項目のnullによる解除
        {
            const data = {
                ...baseData,
                name_kana: null,
                gender: null,
                birth_date: null,
                address: null,
                phone: null,
                email: null,
                disability_name: null,
                medication: null,
                seizure: null,
                disability_history: null,
                next_followup_date: null,
                remarks: null
            };

            const result = await request(
                "PUT",
                `/${visitorId}`,
                data
            );

            assert.equal(result.status, 200);

            const updated = getVisitor(visitorId);

            for (const [key, value] of Object.entries(data)) {
                if (value === null) {
                    assert.equal(updated[key], null, key);
                }
            }

            assert.equal(updated.name, data.name);
            assert.equal(updated.staff_name, data.staff_name);
            assert.equal(
                updated.actual_visit_date,
                data.actual_visit_date
            );

            console.log("OK: A-02 任意項目のnullによる解除");
        }

        // A-03：手帳情報の全置換
        {
            // 置換前の手帳情報を準備する
            db.prepare(`
                INSERT INTO visitor_certificates (
                    visitor_id,
                    certificate_type
                )
                VALUES (?, ?)
            `).run(visitorId, "身体障害者手帳");

            assert.equal(getCertificates(visitorId).length, 1);

            const data = {
                ...baseData,
                certificates: [
                    {
                        certificate_type: "療育手帳",
                        certificate_grade: "B",
                        certificate_acquired_month: "2020-04"
                    },
                    {
                        certificate_type: "精神障害者保健福祉手帳",
                        certificate_grade: null,
                        certificate_acquired_month: null
                    }
                ]
            };

            const result = await request(
                "PUT",
                `/${visitorId}`,
                data
            );

            assert.equal(result.status, 200);

            const certificates = getCertificates(visitorId);

            assert.equal(certificates.length, 2);

            assert.deepEqual(
                certificates.find(c =>
                    c.certificate_type === "療育手帳"
                ),
                data.certificates[0]
            );

            assert.deepEqual(
                certificates.find(c =>
                    c.certificate_type === "精神障害者保健福祉手帳"
                ),
                data.certificates[1]
            );

            assert.ok(
                !certificates.some(c =>
                    c.certificate_type === "身体障害者手帳"
                )
            );

            console.log("OK: A-03 手帳情報の全置換");
        }

        // A-04：空配列による手帳全解除
        {
            assert.equal(getCertificates(visitorId).length, 2);

            const result = await request(
                "PUT",
                `/${visitorId}`,
                {
                    ...baseData,
                    certificates: []
                }
            );

            assert.equal(result.status, 200);
            assert.equal(getCertificates(visitorId).length, 0);

            console.log("OK: A-04 空配列による手帳全解除");
        }

        // A-05：自分自身の重複除外
        {
            const before = getVisitor(visitorId);

            const data = {
                ...baseData,
                name: before.name,
                actual_visit_date: before.actual_visit_date,
                remarks: "自己重複除外テスト",
                confirm_duplicate: false
            };

            const result = await request(
                "PUT",
                `/${visitorId}`,
                data
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.data.id, visitorId);

            assert.equal(
                getVisitor(visitorId).remarks,
                "自己重複除外テスト"
            );

            const count = db.prepare(`
                SELECT COUNT(*) AS count
                FROM visitors
            `).get().count;

            assert.equal(count, 1);

            console.log("OK: A-05 自分自身の重複除外");
        }

        // ===== B： 入力検証・存在確認 =====

        // B-01：不正な見学者ID
        {
            const invalidIds = [
                "abc",
                "0",
                "-1"
            ];

            for (const id of invalidIds) {
                await assertRejectedUpdate(
                    id,
                    baseData,
                    400,
                    "VALIDATION_ERROR",
                    "id"
                );
            }

            console.log("OK: B-01 不正な見学者ID");
        }

        // B-02：存在しない見学者ID
        {
            const missingId = 999999;

            assert.equal(
                getVisitor(missingId),
                undefined
            );

            await assertRejectedUpdate(
                missingId,
                baseData,
                404,
                "NOT_FOUND"
            );

            console.log("OK: B-02 存在しない見学者ID");
        }

        // B-03：PUTの必須キー不足
        {
            const missingKeys = [
                "name",
                "address",
                "certificates"
            ];

            for (const key of missingKeys) {
                const data = { ...baseData };

                delete data[key];

                await assertRejectedUpdate(
                    visitorId,
                    data,
                    400,
                    "VALIDATION_ERROR",
                    key
                );
            }

            console.log("OK: B-03 PUTの必須キー不足");
        }

        // B-04：手帳情報の必須キー不足
        {
            const certificate = {
                certificate_type: "療育手帳",
                certificate_grade: "B",
                certificate_acquired_month: "2020-04"
            };

            const missingKeys = [
                "certificate_type",
                "certificate_grade",
                "certificate_acquired_month"
            ];

            for (const key of missingKeys) {
                const incompleteCertificate = {
                    ...certificate
                };

                delete incompleteCertificate[key];

                const data = {
                    ...baseData,
                    certificates: [
                        incompleteCertificate
                    ]
                };

                await assertRejectedUpdate(
                    visitorId,
                    data,
                    400,
                    "VALIDATION_ERROR",
                    `certificates[0].${key}`
                );
            }

            console.log("OK: B-04 手帳情報の必須キー不足");
        }

        // B-05：代表的な不正入力値
        {
            const invalidCases = [
                {
                    field: "name",
                    value: ""
                },
                {
                    field: "address",
                    value: 123
                },
                {
                    field: "actual_visit_date",
                    value: "2026-02-30"
                },
                {
                    field: "disability_history",
                    value: null
                }
            ];

            for (const { field, value } of invalidCases) {
                const data = {
                    ...baseData,
                    [field]: value
                };

                await assertRejectedUpdate(
                    visitorId,
                    data,
                    400,
                    "VALIDATION_ERROR",
                    field
                );
            }

            // T-10：手帳情報のエラーパスを検証する
            const validCertificates = [
                {
                    certificate_type: "身体障害者手帳",
                    certificate_grade: null,
                    certificate_acquired_month: null
                },
                {
                    certificate_type: "療育手帳",
                    certificate_grade: null,
                    certificate_acquired_month: null
                },
                {
                    certificate_type: "精神障害者保健福祉手帳",
                    certificate_grade: null,
                    certificate_acquired_month: null
                }
            ];

            const invalidCertificateCases = [
                {
                    // 配列形式の不正
                    certificates: null,
                    field: "certificates"
                },
                {
                    // 最大件数超過
                    certificates: [
                        ...validCertificates,
                        validCertificates[0]
                    ],
                    field: "certificates"
                },
                {
                    // 同一手帳区分の重複
                    certificates: [
                        validCertificates[0],
                        validCertificates[0]
                    ],
                    field: "certificates"
                },
                {
                    // 2件目の要素が不正
                    certificates: [
                        validCertificates[0],
                        null
                    ],
                    field: "certificates[1]"
                },
                {
                    // 3件目の要素が不正
                    certificates: [
                        validCertificates[0],
                        validCertificates[1],
                        null
                    ],
                    field: "certificates[2]"
                },
                {
                    // 2件目の等級が不正
                    certificates: [
                        validCertificates[0],
                        {
                            ...validCertificates[1],
                            certificate_grade: "あ".repeat(21)
                        }
                    ],
                    field: "certificates[1].certificate_grade"
                },
                {
                    // 3件目の取得年月が不正
                    certificates: [
                        validCertificates[0],
                        validCertificates[1],
                        {
                            ...validCertificates[2],
                            certificate_acquired_month: "2020-13"
                        }
                    ],
                    field:
                        "certificates[2].certificate_acquired_month"
                },
                {
                    // 未定義のキー
                    certificates: [
                        {
                            ...validCertificates[0],
                            id: 1
                        }
                    ],
                    field: "certificates[0].id"
                },
                {
                    // 確認済みでも手帳区分の検証を省略しない
                    certificates: [
                        validCertificates[0],
                        {
                            ...validCertificates[1],
                            certificate_type: "その他"
                        }
                    ],
                    confirm_duplicate: true,
                    field: "certificates[1].certificate_type"
                }
            ];

            for (const testCase of invalidCertificateCases) {
                const data = {
                    ...baseData,
                    certificates: testCase.certificates
                };

                if (testCase.confirm_duplicate === true) {
                    data.confirm_duplicate = true;
                }

                await assertRejectedUpdate(
                    visitorId,
                    data,
                    400,
                    "VALIDATION_ERROR",
                    testCase.field
                );
            }

            console.log("OK: B-05 代表的な不正入力値");
        }

        // ===== C：重複確認テスト =====

        // 重複確認用の見学者を登録する
        const duplicateCreated = await request("POST", "", {
            name: "重複確認用利用者",
            actual_visit_date: "2026-12-03",
            staff_name: "重複確認用担当者",
            certificates: []
        });

        assert.equal(duplicateCreated.status, 201);

        const duplicateVisitorId =
            duplicateCreated.body.data.id;

        assert.notEqual(duplicateVisitorId, visitorId);

        const duplicateData = {
            ...baseData,
            name: "重複確認用利用者",
            actual_visit_date: "2026-12-03"
        };

        // C-01：他の見学者との重複
        {
            // 確認フラグを省略した場合
            await assertRejectedUpdate(
                visitorId,
                duplicateData,
                409,
                "DUPLICATE_VISITOR"
            );

            // 確認フラグをfalseにした場合
            await assertRejectedUpdate(
                visitorId,
                {
                    ...duplicateData,
                    confirm_duplicate: false
                },
                409,
                "DUPLICATE_VISITOR"
            );

            console.log("OK: C-01 他の見学者との重複");
        }

        // C-02：不正な確認フラグ
        {
            const invalidFlags = [
                "true",
                1,
                null
            ];

            for (const flag of invalidFlags) {
                await assertRejectedUpdate(
                    visitorId,
                    {
                        ...duplicateData,
                        confirm_duplicate: flag
                    },
                    400,
                    "VALIDATION_ERROR",
                    "confirm_duplicate"
                );
            }

            console.log("OK: C-02 不正な確認フラグ");
        }

        // C-03：確認済みの重複更新
        {
            const otherBefore =
                getVisitor(duplicateVisitorId);

            const otherCertificatesBefore =
                getCertificates(duplicateVisitorId);

            const result = await request(
                "PUT",
                `/${visitorId}`,
                {
                    ...duplicateData,
                    confirm_duplicate: true
                }
            );

            assert.equal(result.status, 200);

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    id: visitorId,
                    message: "見学者情報を更新しました。"
                }
            });

            const updated = getVisitor(visitorId);

            assert.equal(
                updated.name,
                duplicateData.name
            );

            assert.equal(
                updated.actual_visit_date,
                duplicateData.actual_visit_date
            );

            // 重複相手のデータが変更されていないこと
            assert.deepEqual(
                getVisitor(duplicateVisitorId),
                otherBefore
            );

            assert.deepEqual(
                getCertificates(duplicateVisitorId),
                otherCertificatesBefore
            );

            // 同一氏名・同一見学日の見学者が2人存在すること
            const count = db.prepare(`
                SELECT COUNT(*) AS count
                FROM visitors
                WHERE name = ?
                    AND actual_visit_date = ?
            `).get(
                duplicateData.name,
                duplicateData.actual_visit_date
            ).count;

            assert.equal(count, 2);
            assert.equal(db.isTransaction, false);

            console.log("OK: C-03 確認済みの重複更新");
        }

        // ===== D：日付整合性テスト =====

        // D-01：アンケート回答日との競合
        {
            // アンケート回答日を12月8日に設定する
            db.prepare(`
                INSERT INTO surveys (
                    visitor_id,
                    response_date
                )
                VALUES (?, ?)
            `).run(visitorId, "2026-12-08");

            const data = {
                ...baseData,
                actual_visit_date: "2026-12-09"
            };

            await assertRejectedUpdate(
                visitorId,
                data,
                409,
                "VISIT_DATE_CONFLICT"
            );

            console.log("OK: D-01 アンケート回答日との競合");
        }

        // D-02：追客対応日との競合
        {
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
                visitorId,
                "2026-12-06",
                "電話",
                "日付整合性テスト1"
            );

            insertHistory.run(
                visitorId,
                "2026-12-10",
                "メール",
                "日付整合性テスト2"
            );

            const data = {
                ...baseData,
                actual_visit_date: "2026-12-07"
            };

            // 通常の日付競合
            await assertRejectedUpdate(
                visitorId,
                data,
                409,
                "VISIT_DATE_CONFLICT"
            );

            // 重複確認フラグでも日付競合は回避できない
            await assertRejectedUpdate(
                visitorId,
                {
                    ...data,
                    confirm_duplicate: true
                },
                409,
                "VISIT_DATE_CONFLICT"
            );

            console.log("OK: D-02 追客対応日との競合");
        }

        // D-03：関連日付と同日の見学日
        {
            // アンケート回答日も最も早い追客対応日と揃える
            db.prepare(`
                UPDATE surveys
                SET response_date = ?
                WHERE visitor_id = ?
            `).run("2026-12-06", visitorId);

            const before = getDatabaseSnapshot();

            const data = {
                ...baseData,
                actual_visit_date: "2026-12-06"
            };

            const result = await request(
                "PUT",
                `/${visitorId}`,
                data
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);
            assert.equal(result.body.data.id, visitorId);

            assert.equal(
                getVisitor(visitorId).actual_visit_date,
                "2026-12-06"
            );

            const after = getDatabaseSnapshot();

            // 関連データが変更されていないこと
            assert.deepEqual(
                after.surveys,
                before.surveys
            );

            assert.deepEqual(
                after.followup_histories,
                before.followup_histories
            );

            assert.deepEqual(
                after.survey_employment_types,
                before.survey_employment_types
            );

            assert.equal(db.isTransaction, false);

            console.log("OK: D-03 関連日付と同日の見学日");
        }

        // D-04：nullの追客対応日の除外
        {
            const created = await request("POST", "", {
                name: "対応日未入力テスト利用者",
                actual_visit_date: "2026-12-01",
                staff_name: "テスト担当者",
                certificates: []
            });

            assert.equal(created.status, 201);

            const nullDateVisitorId =
                created.body.data.id;

            // 対応日が未入力の追客履歴を登録する
            db.prepare(`
                INSERT INTO followup_histories (
                    visitor_id,
                    contact_date,
                    content
                )
                VALUES (?, ?, ?)
            `).run(
                nullDateVisitorId,
                null,
                "対応日未入力のテスト履歴"
            );

            const before = getDatabaseSnapshot();

            const data = {
                ...baseData,
                name: "対応日未入力テスト利用者",
                actual_visit_date: "2026-12-12"
            };

            const result = await request(
                "PUT",
                `/${nullDateVisitorId}`,
                data
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);

            assert.equal(
                result.body.data.id,
                nullDateVisitorId
            );

            assert.equal(
                getVisitor(nullDateVisitorId).actual_visit_date,
                "2026-12-12"
            );

            const after = getDatabaseSnapshot();

            assert.deepEqual(
                after.followup_histories,
                before.followup_histories
            );

            assert.deepEqual(
                after.surveys,
                before.surveys
            );

            assert.equal(db.isTransaction, false);

            console.log("OK: D-04 nullの追客対応日の除外");
        }

        // ===== E：DB整合性・ロールバックテスト =====

        // E-01：他の見学者・関連データの保全
        {
            // 更新対象以外の見学者に手帳情報を登録する
            db.prepare(`
                INSERT INTO visitor_certificates (
                    visitor_id,
                    certificate_type,
                    certificate_grade
                )
                VALUES (?, ?, ?)
            `).run(
                duplicateVisitorId,
                "療育手帳",
                "B"
            );

            // 更新対象のアンケートに希望雇用形態を登録する
            const survey = db.prepare(`
                SELECT id
                FROM surveys
                WHERE visitor_id = ?
            `).get(visitorId);

            assert.ok(survey);

            db.prepare(`
                INSERT INTO survey_employment_types (
                    survey_id,
                    employment_type
                )
                VALUES (?, ?)
            `).run(survey.id, "正社員");

            const before = getDatabaseSnapshot();

            const data = {
                ...baseData,
                actual_visit_date: "2026-12-06",
                remarks: "DB整合性テスト",
                certificates: [
                    {
                        certificate_type: "身体障害者手帳",
                        certificate_grade: "3級",
                        certificate_acquired_month: "2020-04"
                    }
                ]
            };

            const result = await request(
                "PUT",
                `/${visitorId}`,
                data
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);
            assert.equal(result.body.data.id, visitorId);

            assert.equal(
                getVisitor(visitorId).remarks,
                data.remarks
            );

            assert.deepEqual(
                getCertificates(visitorId),
                data.certificates
            );

            const after = getDatabaseSnapshot();

            // 更新対象以外の見学者が変更されていないこと
            assert.deepEqual(
                after.visitors.filter(
                    row => row.id !== visitorId
                ),
                before.visitors.filter(
                    row => row.id !== visitorId
                )
            );

            // 更新対象以外の手帳情報が変更されていないこと
            assert.deepEqual(
                after.visitor_certificates.filter(
                    row => row.visitor_id !== visitorId
                ),
                before.visitor_certificates.filter(
                    row => row.visitor_id !== visitorId
                )
            );

            // アンケート・希望雇用形態・追客履歴の保全
            assert.deepEqual(
                after.surveys,
                before.surveys
            );

            assert.deepEqual(
                after.survey_employment_types,
                before.survey_employment_types
            );

            assert.deepEqual(
                after.followup_histories,
                before.followup_histories
            );

            assert.equal(db.isTransaction, false);

            console.log("OK: E-01 他の見学者・関連データの保全");
        }

        // E-02・E-03で共通して使用する更新データ
        const rollbackData = {
            ...baseData,
            actual_visit_date: "2026-12-06",
            remarks: "ロールバック検証用の更新",
            certificates: [
                {
                    certificate_type: "精神障害者保健福祉手帳",
                    certificate_grade: "2級",
                    certificate_acquired_month: "2021-04"
                },
                {
                    certificate_type: "療育手帳",
                    certificate_grade: "B",
                    certificate_acquired_month: "2022-04"
                }
            ]
        };

        // E-02：強制エラーによるロールバック
        {
            // 既存の手帳情報が存在することを確認する
            const oldCertificates =
                getCertificates(visitorId);

            assert.equal(oldCertificates.length, 1);

            assert.equal(
                oldCertificates[0].certificate_type,
                "身体障害者手帳"
            );

            // 2件目の手帳登録時に強制エラーを発生させる
            db.exec(`
                CREATE TEMP TRIGGER test_update_certificate_failure
                BEFORE INSERT ON visitor_certificates
                WHEN NEW.certificate_type = '療育手帳'
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'テスト用強制エラー'
                    );
                END;
            `);

            try {
                const before = getDatabaseSnapshot();

                const result = await request(
                    "PUT",
                    `/${visitorId}`,
                    rollbackData
                );

                assert.equal(result.status, 500);

                assert.deepEqual(result.body, {
                    success: false,
                    error: {
                        code: "INTERNAL_ERROR",
                        message: "サーバー内部エラーが発生しました。"
                    }
                });

                // 全5テーブルが更新前の状態に戻っていること
                assert.deepEqual(
                    getDatabaseSnapshot(),
                    before
                );

                // 削除されたはずの既存手帳情報も復元されること
                assert.deepEqual(
                    getCertificates(visitorId),
                    oldCertificates
                );

                assert.equal(db.isTransaction, false);

            } finally {
                // テスト専用トリガーを必ず削除する
                db.exec(`
                    DROP TRIGGER IF EXISTS
                    temp.test_update_certificate_failure;
                `);
            }

            console.log("OK: E-02 強制エラーによるロールバック");
        }

        // E-03：エラー後の正常復帰・DB整合性
        {
            // テスト専用トリガーが削除されていること
            const trigger = db.prepare(`
                SELECT name
                FROM sqlite_temp_master
                WHERE type = 'trigger'
                    AND name = ?
            `).get("test_update_certificate_failure");

            assert.equal(trigger, undefined);

            const before = getDatabaseSnapshot();

            // E-02と同じデータで更新を再実行する
            const result = await request(
                "PUT",
                `/${visitorId}`,
                rollbackData
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);
            assert.equal(result.body.data.id, visitorId);

            const updated = getVisitor(visitorId);

            assert.equal(
                updated.remarks,
                rollbackData.remarks
            );

            const certificates =
                getCertificates(visitorId);

            assert.equal(certificates.length, 2);

            for (const expected of rollbackData.certificates) {
                assert.deepEqual(
                    certificates.find(
                        row =>
                            row.certificate_type
                            === expected.certificate_type
                    ),
                    expected
                );
            }

            const after = getDatabaseSnapshot();

            // 更新対象以外のデータが維持されていること
            assert.deepEqual(
                after.visitors.filter(
                    row => row.id !== visitorId
                ),
                before.visitors.filter(
                    row => row.id !== visitorId
                )
            );

            assert.deepEqual(
                after.visitor_certificates.filter(
                    row => row.visitor_id !== visitorId
                ),
                before.visitor_certificates.filter(
                    row => row.visitor_id !== visitorId
                )
            );

            assert.deepEqual(after.surveys, before.surveys);

            assert.deepEqual(
                after.survey_employment_types,
                before.survey_employment_types
            );

            assert.deepEqual(
                after.followup_histories,
                before.followup_histories
            );

            // 最終レコード数の確認
            assert.equal(after.visitors.length, 3);
            assert.equal(after.visitor_certificates.length, 3);
            assert.equal(after.surveys.length, 1);
            assert.equal(after.survey_employment_types.length, 1);
            assert.equal(after.followup_histories.length, 3);

            // 外部キー制約が有効であること
            const foreignKeys = db.prepare(`
                PRAGMA foreign_keys
            `).get();

            assert.equal(foreignKeys.foreign_keys, 1);

            // 外部キー違反が存在しないこと
            const violations = db.prepare(`
                PRAGMA foreign_key_check
            `).all();

            assert.equal(violations.length, 0);

            // DBの整合性に異常がないこと
            const integrity = db.prepare(`
                PRAGMA integrity_check
            `).all();

            assert.equal(integrity.length, 1);
            assert.equal(integrity[0].integrity_check, "ok");

            assert.equal(db.isTransaction, false);

            console.log("OK: E-03 エラー後の正常復帰・DB整合性");
        }

        console.log("見学者更新APIの全機能テストに成功しました。");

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
