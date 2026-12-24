const assert = require("node:assert/strict");
const {
    getTodayJst,
    getCurrentMonthJst
} = require("../src/utils/date");

const {
    createTestDatabase
} = require("./helpers/createTestDatabase");

const { createApp } = require("../app");

async function runTests() {
    const db = createTestDatabase();
    let server;

    try {
        // テスト専用のアプリを生成する
        const app = createApp(db);

        // 空いているポートでテストサーバーを起動する
        await new Promise((resolve, reject) => {
            server = app.listen(0, "127.0.0.1", resolve);
            server.once("error", reject);
        });

        const baseUrl =
            `http://127.0.0.1:${server.address().port}`;

        // 新規登録APIへのリクエストを共通化する
        async function request(data) {
            const response = await fetch(
                `${baseUrl}/api/visitors`,
                {
                    method: "POST",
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

                // JSON文字列をそのまま送信する
        async function requestRaw(rawBody) {
            const response = await fetch(
                `${baseUrl}/api/visitors`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: rawBody
                }
            );

            return {
                status: response.status,
                body: await response.json()
            };
        }

        // テスト用DBの初期状態を確認する
        assert.equal(
            db.prepare(
                "SELECT COUNT(*) AS count FROM visitors"
            ).get().count,
            0
        );

        assert.equal(
            db.prepare(
                "SELECT COUNT(*) AS count FROM visitor_certificates"
            ).get().count,
            0
        );

        console.log("OK: テスト環境の準備");

        // 最小必須項目で見学者を登録する
        const minimumData = {
            name: "山田太郎",
            actual_visit_date: "2026-12-01",
            staff_name: "佐藤",
            certificates: []
        };

        const minimumResult = await request(minimumData);

        // HTTPステータスとレスポンス形式を確認する
        assert.equal(minimumResult.status, 201);

        assert.deepEqual(minimumResult.body, {
            success: true,
            data: {
                id: 1,
                message: "見学者情報を登録しました。"
            }
        });

        console.log("OK: 最小必須項目での新規登録");

        // 登録された見学者情報をDBから直接取得する
        const minimumId = minimumResult.body.data.id;

        const minimumVisitor = db.prepare(`
            SELECT *
            FROM visitors
            WHERE id = ?
        `).get(minimumId);

        // 登録件数を確認する
        assert.equal(
            db.prepare(
                "SELECT COUNT(*) AS count FROM visitors"
            ).get().count,
            1
        );

        // 必須項目の保存内容を確認する
        assert.equal(minimumVisitor.id, minimumId);
        assert.equal(minimumVisitor.name, minimumData.name);
        assert.equal(
            minimumVisitor.actual_visit_date,
            minimumData.actual_visit_date
        );
        assert.equal(
            minimumVisitor.staff_name,
            minimumData.staff_name
        );

        console.log("OK: 見学者基本情報の保存");

        // 省略した任意項目がnullで保存されていることを確認する
        const optionalFields = [
            "name_kana",
            "gender",
            "birth_date",
            "address",
            "phone",
            "email",
            "disability_name",
            "medication",
            "seizure",
            "disability_history",
            "next_followup_date",
            "remarks"
        ];

        for (const field of optionalFields) {
            assert.equal(
                minimumVisitor[field],
                null,
                `${field}はnullである必要があります。`
            );
        }

        console.log("OK: 任意項目のnull正規化");

        // 手帳未選択の場合は子テーブルに登録しない
        assert.equal(
            db.prepare(`
                SELECT COUNT(*) AS count
                FROM visitor_certificates
            `).get().count,
            0
        );

        console.log("OK: 手帳未選択での登録");

        // 登録日時と更新日時を確認する
        assert.equal(
            minimumVisitor.created_at,
            minimumVisitor.updated_at
        );

        assert.equal(
            new Date(minimumVisitor.created_at).toISOString(),
            minimumVisitor.created_at
        );

        console.log("OK: 登録日時・更新日時");

        // 任意項目と3種類の手帳情報を含めて登録する
        const fullData = {
            name: "  鈴木花子  ",
            name_kana: "スズキハナコ",
            gender: "女性",
            birth_date: "1995-05-15",
            address: "架空市テスト町1-2-3",
            phone: "000-0000-0000",
            email: "hanako@example.com",
            disability_name: "身体障害",
            medication: "有り",
            seizure: "無し",
            disability_history: "服薬による体調管理を行っている。",
            actual_visit_date: "2026-12-03",
            staff_name: "田中",
            next_followup_date: "2027-01-10",
            remarks: "  次回面談を予定  ",
            certificates: [
                {
                    certificate_type: "身体障害者手帳",
                    certificate_grade: " 2級 ",
                    certificate_acquired_month: "2020-04"
                },
                {
                    certificate_type: "療育手帳",
                    certificate_grade: "B",
                    certificate_acquired_month: "2021-06"
                },
                {
                    certificate_type: "精神障害者保健福祉手帳",
                    certificate_grade: "3級",
                    certificate_acquired_month: "2023-08"
                }
            ]
        };

        const fullResult = await request(fullData);

        assert.equal(fullResult.status, 201);

        assert.deepEqual(fullResult.body, {
            success: true,
            data: {
                id: 2,
                message: "見学者情報を登録しました。"
            }
        });

        console.log("OK: 全項目での新規登録");

        //
        const fullId = fullResult.body.data.id;

        const fullVisitor = db.prepare(`
            SELECT *
            FROM visitors
            WHERE id = ?
        `).get(fullId);

        assert.equal(
            db.prepare(
                "SELECT COUNT(*) AS count FROM visitors"
            ).get().count,
            2
        );

        // 入力値と正規化後の保存内容を比較する
        const {
            certificates: fullCertificates,
            ...expectedVisitor
        } = fullData;

        for (const [field, value] of Object.entries(expectedVisitor)) {
            assert.equal(
                fullVisitor[field],
                value.trim(),
                `${field}の保存内容が一致しません。`
            );
        }

        console.log("OK: 全基本情報15項目の保存");

        // 登録された手帳情報を取得する
        const savedCertificates = db.prepare(`
            SELECT
                visitor_id,
                certificate_type,
                certificate_grade,
                certificate_acquired_month
            FROM visitor_certificates
            WHERE visitor_id = ?
            ORDER BY id
        `).all(fullId);

        // 手帳情報の登録件数を確認する
        assert.equal(savedCertificates.length, 3);

        assert.equal(
            db.prepare(`
                SELECT COUNT(*) AS count
                FROM visitor_certificates
            `).get().count,
            3
        );

        console.log("OK: 手帳情報3種類の登録");

        // 手帳情報の保存内容を確認する
        for (let i = 0; i < fullCertificates.length; i++) {
            const expected = fullCertificates[i];
            const saved = savedCertificates[i];

            assert.equal(
                saved.certificate_type,
                expected.certificate_type
            );

            assert.equal(
                saved.certificate_grade,
                expected.certificate_grade.trim()
            );

            assert.equal(
                saved.certificate_acquired_month,
                expected.certificate_acquired_month
            );
        }

        console.log("OK: 手帳情報の保存内容");

        // 親テーブルとの関連付けを確認する
        for (const certificate of savedCertificates) {
            assert.equal(certificate.visitor_id, fullId);
        }

        console.log("OK: 親子テーブルの関連付け");

        const normalizedResult = await request({
            name: "  高橋一郎  ",
            actual_visit_date: "2026-12-05",
            staff_name: "  佐藤  ",
            name_kana: "",
            address: "   ",
            medication: null,
            seizure: " ",
            remarks: "  テスト登録  ",
            certificates: [
                {
                    certificate_type: "療育手帳",
                    certificate_grade: " "
                }
            ]
        });

        assert.equal(normalizedResult.status, 201);
        assert.equal(normalizedResult.body.success, true);

        const normalizedId = normalizedResult.body.data.id;

        const normalizedVisitor = db.prepare(`
            SELECT *
            FROM visitors
            WHERE id = ?
        `).get(normalizedId);

        assert.equal(normalizedVisitor.name, "高橋一郎");
        assert.equal(normalizedVisitor.staff_name, "佐藤");
        assert.equal(normalizedVisitor.name_kana, null);
        assert.equal(normalizedVisitor.address, null);
        assert.equal(normalizedVisitor.medication, null);
        assert.equal(normalizedVisitor.seizure, null);
        assert.equal(normalizedVisitor.remarks, "テスト登録");

        const normalizedCertificate = db.prepare(`
            SELECT *
            FROM visitor_certificates
            WHERE visitor_id = ?
        `).get(normalizedId);

        assert.equal(normalizedCertificate.certificate_type, "療育手帳");
        assert.equal(normalizedCertificate.certificate_grade, null);
        assert.equal(normalizedCertificate.certificate_acquired_month, null);

        console.log("OK: 空白・空文字・省略項目の正規化");

        // 見学者と手帳情報の登録件数を取得する
        function getCounts() {
            return {
                visitors: db.prepare(
                    "SELECT COUNT(*) AS count FROM visitors"
                ).get().count,

                certificates: db.prepare(
                    "SELECT COUNT(*) AS count FROM visitor_certificates"
                ).get().count
            };
        }

        // 入力不正によるエラーと登録件数を検証する
        async function assertValidationError(data, field) {
            const before = getCounts();

            const result = await request(data);

            assert.equal(result.status, 400);
            assert.equal(result.body.success, false);
            assert.equal(
                result.body.error.code,
                "VALIDATION_ERROR"
            );

            const fieldErrors = result.body.error.field_errors;

            // 期待する項目エラーキーだけが返されること
            assert.deepEqual(
                Object.keys(fieldErrors),
                [field]
            );

            assert.equal(
                typeof result.body.error.field_errors[field],
                "string"
            );

            // 不正なデータが登録されていないことを確認する
            assert.deepEqual(getCounts(), before);
        }

        // 異常系テストで使用する正常な基準データ
        const validData = {
            name: "中村次郎",
            actual_visit_date: "2026-12-10",
            staff_name: "佐藤",
            certificates: []
        };

        // 必須キーを1つずつ削除して検証する
        const missingFields = [
            "name",
            "actual_visit_date",
            "staff_name",
            "certificates"
        ];

        for (const field of missingFields) {
            const data = { ...validData };

            delete data[field];

            await assertValidationError(data, field);

            console.log(`OK: 必須キーの欠落（${field}）`);
        }

        // 必須項目の値が不正な場合
        await assertValidationError(
            { ...validData, name: "" },
            "name"
        );

        console.log("OK: 氏名が空文字");

        await assertValidationError(
            { ...validData, actual_visit_date: null },
            "actual_visit_date"
        );

        console.log("OK: 見学日がnull");

        await assertValidationError(
            { ...validData, staff_name: "   " },
            "staff_name"
        );

        console.log("OK: 担当者が空白のみ");

        // 未定義のキー
        await assertValidationError(
            { ...validData, visit_status: "見学済" },
            "visit_status"
        );

        console.log("OK: 未定義のキー");

        // リクエスト構造の不正
        await assertValidationError([], "body");

        console.log("OK: リクエストが配列");

        await assertValidationError({}, "name");

        console.log("OK: リクエストが空オブジェクト");

        // 各項目の最大文字数を超える入力を検証する
        const lengthLimits = [
            ["name", 50],
            ["name_kana", 100],
            ["gender", 30],
            ["address", 300],
            ["phone", 20],
            ["email", 254],
            ["disability_name", 200],
            ["disability_history", 500],
            ["staff_name", 50],
            ["remarks", 500]
        ];

        for (const [field, maxLength] of lengthLimits) {
            const value = field === "email"
                ? "a".repeat(maxLength + 1 - "@example.com".length)
                    + "@example.com"
                : "あ".repeat(maxLength + 1);

            const data = {
                ...validData,
                [field]: value
            };

            await assertValidationError(data, field);

            console.log(`OK: 文字数超過（${field}）`);
        }

        // 文字列項目に異なるデータ型が指定された場合
        const invalidTypes = [
            ["name", 123],
            ["gender", true],
            ["address", {}],
            ["phone", []]
        ];

        for (const [field, value] of invalidTypes) {
            await assertValidationError(
                { ...validData, [field]: value },
                field
            );

            console.log(`OK: データ型不正（${field}）`);
        }

        // メールアドレスの形式不正
        await assertValidationError(
            { ...validData, email: "invalid-email" },
            "email"
        );

        console.log("OK: メールアドレスの形式不正");

        // NUL文字を含む文字列
        await assertValidationError(
            { ...validData, name: "中村\0次郎" },
            "name"
        );

        console.log("OK: NUL文字の混入");

        // YYYY-MM-DD形式に従っていない日付を検証する
        const invalidDateFormats = [
            ["birth_date", "1995/05/15"],
            ["actual_visit_date", "2026-12-1"],
            ["next_followup_date", "2027年1月10日"]
        ];

        for (const [field, value] of invalidDateFormats) {
            await assertValidationError(
                { ...validData, [field]: value },
                field
            );

            console.log(`OK: 日付形式不正（${field}）`);
        }

        // 書式は正しくても実在しない日付を検証する
        const invalidDates = [
            ["birth_date", "1995-02-29"],
            ["actual_visit_date", "2026-04-31"],
            ["next_followup_date", "2026-13-01"],
            ["birth_date", "0000-01-01"]
        ];

        for (const [field, value] of invalidDates) {
            await assertValidationError(
                { ...validData, [field]: value },
                field
            );

            console.log(`OK: 無効な日付（${field}: ${value}）`);
        }

        // 日本時間の翌日を生成する
        const tomorrowDate = new Date(
            `${getTodayJst()}T00:00:00.000Z`
        );

        tomorrowDate.setUTCDate(
            tomorrowDate.getUTCDate() + 1
        );

        const tomorrow = tomorrowDate
            .toISOString()
            .slice(0, 10);

        // 未来の生年月日と見学日を拒否する
        for (const field of ["birth_date", "actual_visit_date"]) {
            await assertValidationError(
                { ...validData, [field]: tomorrow },
                field
            );

            console.log(`OK: 未来日不正（${field}）`);
        }

        // 服薬・発作の不正な選択値とデータ型を検証する
        const invalidChoices = [
            ["medication", "不明"],
            ["seizure", "不明"],
            ["medication", true],
            ["seizure", 1]
        ];

        for (const [field, value] of invalidChoices) {
            await assertValidationError(
                { ...validData, [field]: value },
                field
            );

            console.log(
                `OK: 選択値不正（${field}: ${value}）`
            );
        }

        // 服薬・発作と障害経緯の相関条件を検証する
        const invalidHistoryCases = [
            {
                label: "服薬有り・障害経緯省略",
                data: {
                    medication: "有り",
                    seizure: "無し"
                }
            },
            {
                label: "発作有り・障害経緯null",
                data: {
                    medication: "無し",
                    seizure: "有り",
                    disability_history: null
                }
            },
            {
                label: "両方有り・障害経緯空文字",
                data: {
                    medication: "有り",
                    seizure: "有り",
                    disability_history: ""
                }
            },
            {
                label: "服薬有り・障害経緯空白のみ",
                data: {
                    medication: "有り",
                    disability_history: "   "
                }
            },
            {
                label: "選択値の正規化後の相関条件",
                data: {
                    medication: " 有り "
                }
            }
        ];

        for (const testCase of invalidHistoryCases) {
            await assertValidationError(
                {
                    ...validData,
                    ...testCase.data
                },
                "disability_history"
            );

            console.log(`OK: ${testCase.label}`);
        }

        // 手帳情報の配列形式と最大件数を検証する
        const invalidCertificateArrays = [
            ["null", null],
            ["文字列", "身体障害者手帳"],
            ["オブジェクト", {
                certificate_type: "身体障害者手帳"
            }],
            ["4件", [
                { certificate_type: "身体障害者手帳" },
                { certificate_type: "療育手帳" },
                { certificate_type: "精神障害者保健福祉手帳" },
                { certificate_type: "身体障害者手帳" }
            ]]
        ];

        for (const [label, value] of invalidCertificateArrays) {
            await assertValidationError(
                { ...validData, certificates: value },
                "certificates"
            );

            console.log(`OK: 手帳情報の配列不正（${label}）`);
        }

        // 手帳情報の各要素の構造を検証する
        const invalidCertificateObjects = [
            {
                label: "要素がnull",
                value: [null],
                field: "certificates[0]"
            },
            {
                label: "要素が文字列",
                value: ["身体障害者手帳"],
                field: "certificates[0]"
            },
            {
                label: "要素が配列",
                value: [[]],
                field: "certificates[0]"
            },
            {
                label: "手帳区分のキー欠落",
                value: [{}],
                field: "certificates[0].certificate_type"
            },
            {
                label: "未定義のキー",
                value: [{
                    certificate_type: "身体障害者手帳",
                    id: 1
                }],
                field: "certificates[0].id"
            },
            {
                label: "2件目の要素が不正",
                value: [
                    { certificate_type: "身体障害者手帳" },
                    null
                ],
                field: "certificates[1]"
            }
        ];

        for (const testCase of invalidCertificateObjects) {
            await assertValidationError(
                {
                    ...validData,
                    certificates: testCase.value
                },
                testCase.field
            );

            console.log(`OK: 手帳情報の構造不正（${testCase.label}）`);
        }

        // 手帳区分の不正な入力値を検証する
        const invalidCertificateTypes = [
            ["未定義の区分", "その他"],
            ["null", null],
            ["空文字", ""],
            ["空白のみ", "   "],
            ["数値型", 1]
        ];

        for (const [label, value] of invalidCertificateTypes) {
            await assertValidationError(
                {
                    ...validData,
                    certificates: [
                        { certificate_type: value }
                    ]
                },
                "certificates[0].certificate_type"
            );

            console.log(`OK: 手帳区分不正（${label}）`);
        }

        // 等級の文字数制限とデータ型を検証する
        const invalidCertificateGrades = [
            ["文字数超過", "あ".repeat(21)],
            ["数値型", 2]
        ];

        for (const [label, value] of invalidCertificateGrades) {
            await assertValidationError(
                {
                    ...validData,
                    certificates: [
                        {
                            certificate_type: "身体障害者手帳",
                            certificate_grade: value
                        }
                    ]
                },
                "certificates[0].certificate_grade"
            );

            console.log(`OK: 手帳等級不正（${label}）`);
        }

        // 日本時間を基準に翌月を生成する
        const nextMonthDate = new Date(
            `${getCurrentMonthJst()}-01T00:00:00.000Z`
        );

        nextMonthDate.setUTCMonth(
            nextMonthDate.getUTCMonth() + 1
        );

        const nextMonth = nextMonthDate
            .toISOString()
            .slice(0, 7);

        // 手帳取得年月の不正な入力を検証する
        const invalidCertificateMonths = [
            ["書式不正", "2020/04"],
            ["存在しない月", "2020-13"],
            ["数値型", 202004],
            ["未来月", nextMonth]
        ];

        for (const [label, value] of invalidCertificateMonths) {
            await assertValidationError(
                {
                    ...validData,
                    certificates: [
                        {
                            certificate_type: "身体障害者手帳",
                            certificate_acquired_month: value
                        }
                    ]
                },
                "certificates[0].certificate_acquired_month"
            );

            console.log(`OK: 手帳取得年月不正（${label}）`);
        }

        // T-10：2件目・3件目の手帳エラーパスを検証する
        const indexedCertificateCases = [
            {
                label: "3件目の要素が不正",
                certificates: [
                    {
                        certificate_type: "身体障害者手帳"
                    },
                    {
                        certificate_type: "療育手帳"
                    },
                    null
                ],
                field: "certificates[2]"
            },
            {
                label: "2件目の等級が不正",
                certificates: [
                    {
                        certificate_type: "身体障害者手帳"
                    },
                    {
                        certificate_type: "療育手帳",
                        certificate_grade: "あ".repeat(21)
                    }
                ],
                field: "certificates[1].certificate_grade"
            },
            {
                label: "3件目の取得年月が不正",
                certificates: [
                    {
                        certificate_type: "身体障害者手帳"
                    },
                    {
                        certificate_type: "療育手帳"
                    },
                    {
                        certificate_type: "精神障害者保健福祉手帳",
                        certificate_acquired_month: "2020-13"
                    }
                ],
                field: "certificates[2].certificate_acquired_month"
            }
        ];

        // 全5テーブルのデータを取得する
        function getIndexedCertificateSnapshot() {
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
                    db.prepare(
                        `SELECT * FROM ${table} ORDER BY id`
                    ).all()
                ])
            );
        }

        for (const testCase of indexedCertificateCases) {
            const before = getIndexedCertificateSnapshot();

            await assertValidationError(
                {
                    ...validData,
                    certificates: testCase.certificates
                },
                testCase.field
            );

            // 登録拒否時に全テーブルが変更されていないこと
            assert.deepEqual(
                getIndexedCertificateSnapshot(),
                before
            );

            assert.equal(db.isTransaction, false);

            console.log(`OK: T-10 ${testCase.label}`);
        }

        // 同一手帳区分の重複を検証する
        await assertValidationError(
            {
                ...validData,
                certificates: [
                    {
                        certificate_type: "身体障害者手帳",
                        certificate_grade: "1級"
                    },
                    {
                        certificate_type: "身体障害者手帳",
                        certificate_grade: "2級"
                    }
                ]
            },
            "certificates"
        );

        console.log("OK: 手帳区分の重複");

        // 正規化後に同一となる手帳区分を検証する
        await assertValidationError(
            {
                ...validData,
                certificates: [
                    {
                        certificate_type: "療育手帳"
                    },
                    {
                        certificate_type: " 療育手帳 "
                    }
                ]
            },
            "certificates"
        );

        console.log("OK: 正規化後の手帳区分の重複");

        // 重複登録エラーとDBの登録件数を検証する
        async function assertDuplicateError(data) {
            const before = getCounts();

            const result = await request(data);

            assert.equal(result.status, 409);

            assert.deepEqual(result.body, {
                success: false,
                error: {
                    code: "DUPLICATE_VISITOR",
                    message: "同一氏名・同一見学日の見学者が既に登録されています。"
                }
            });

            // 親・子テーブルの登録件数が変化していないことを確認する
            assert.deepEqual(getCounts(), before);
        }

        // 同一氏名・同一見学日の重複を検証する
        const duplicateCases = [
            {
                label: "同一氏名・同一見学日",
                data: {}
            },
            {
                label: "氏名の正規化後に重複",
                data: {
                    name: "  山田太郎  "
                }
            },
            {
                label: "担当者が異なる場合でも重複",
                data: {
                    staff_name: "田中",
                    certificates: [
                        {
                            certificate_type: "療育手帳"
                        }
                    ]
                }
            },
            {
                label: "confirm_duplicateがfalse",
                data: {
                    confirm_duplicate: false
                }
            }
        ];

        for (const testCase of duplicateCases) {
            await assertDuplicateError({
                ...minimumData,
                ...testCase.data
            });

            console.log(`OK: 重複登録拒否（${testCase.label}）`);
        }

        // 氏名と見学日の片方だけが一致する場合は登録できる
        const nonDuplicateCases = [
            {
                label: "同一氏名・異なる見学日",
                data: {
                    actual_visit_date: "2026-12-02"
                }
            },
            {
                label: "異なる氏名・同一見学日",
                data: {
                    name: "伊藤健一"
                }
            }
        ];

        for (const testCase of nonDuplicateCases) {
            const data = {
                ...minimumData,
                ...testCase.data
            };

            const before = getCounts();

            const result = await request(data);

            assert.equal(result.status, 201);
            assert.equal(result.body.success, true);

            const savedVisitor = db.prepare(`
                SELECT name, actual_visit_date
                FROM visitors
                WHERE id = ?
            `).get(result.body.data.id);

            assert.equal(savedVisitor.name, data.name);

            assert.equal(
                savedVisitor.actual_visit_date,
                data.actual_visit_date
            );

            assert.deepEqual(getCounts(), {
                visitors: before.visitors + 1,
                certificates: before.certificates
            });

            console.log(`OK: 重複対象外の登録（${testCase.label}）`);
        }

        // 重複を確認したうえで新規登録する
        const confirmedData = {
            ...minimumData,
            confirm_duplicate: true,
            certificates: [
                {
                    certificate_type: "身体障害者手帳",
                    certificate_grade: "2級",
                    certificate_acquired_month: "2020-04"
                }
            ]
        };

        const beforeConfirmed = getCounts();

        const confirmedResult = await request(confirmedData);

        assert.equal(confirmedResult.status, 201);

        const confirmedId = confirmedResult.body.data.id;

        assert.deepEqual(confirmedResult.body, {
            success: true,
            data: {
                id: confirmedId,
                message: "見学者情報を登録しました。"
            }
        });

        // 既存の見学者とは異なるIDで登録される
        assert.notEqual(confirmedId, minimumId);

        // 同一氏名・同一見学日の見学者を取得する
        const duplicateVisitors = db.prepare(`
            SELECT id
            FROM visitors
            WHERE name = ?
              AND actual_visit_date = ?
            ORDER BY id
        `).all(
            confirmedData.name,
            confirmedData.actual_visit_date
        );

        assert.deepEqual(
            duplicateVisitors.map(visitor => visitor.id),
            [minimumId, confirmedId]
        );

        // 新しい見学者に手帳情報が関連付けられている
        const confirmedCertificate = db.prepare(`
            SELECT
                visitor_id,
                certificate_type,
                certificate_grade,
                certificate_acquired_month
            FROM visitor_certificates
            WHERE visitor_id = ?
        `).get(confirmedId);

        assert.equal(
            confirmedCertificate.visitor_id,
            confirmedId
        );

        assert.equal(
            confirmedCertificate.certificate_type,
            "身体障害者手帳"
        );

        assert.equal(confirmedCertificate.certificate_grade, "2級");

        assert.equal(
            confirmedCertificate.certificate_acquired_month,
            "2020-04"
        );

        assert.deepEqual(getCounts(), {
            visitors: beforeConfirmed.visitors + 1,
            certificates: beforeConfirmed.certificates + 1
        });

        console.log("OK: 確認済みの重複登録");

        // 重複がなくても確認フラグがtrueなら登録できる
        const beforeNonDuplicateConfirmed = getCounts();

        const nonDuplicateConfirmedResult = await request({
            ...validData,
            confirm_duplicate: true
        });

        assert.equal(
            nonDuplicateConfirmedResult.status,
            201
        );

        assert.equal(
            nonDuplicateConfirmedResult.body.success,
            true
        );

        const nonDuplicateConfirmedVisitor = db.prepare(`
            SELECT name, actual_visit_date
            FROM visitors
            WHERE id = ?
        `).get(nonDuplicateConfirmedResult.body.data.id);

        assert.equal(
            nonDuplicateConfirmedVisitor.name,
            validData.name
        );

        assert.equal(
            nonDuplicateConfirmedVisitor.actual_visit_date,
            validData.actual_visit_date
        );

        assert.deepEqual(getCounts(), {
            visitors: beforeNonDuplicateConfirmed.visitors + 1,
            certificates: beforeNonDuplicateConfirmed.certificates
        });

        console.log("OK: 重複なし・確認フラグtrue");

        // boolean型以外の確認フラグを拒否する
        const invalidConfirmDuplicates = [
            ["文字列true", "true"],
            ["文字列false", "false"],
            ["数値1", 1],
            ["数値0", 0],
            ["null", null],
            ["配列", []],
            ["オブジェクト", {}]
        ];

        for (const [label, value] of invalidConfirmDuplicates) {
            await assertValidationError(
                {
                    ...minimumData,
                    confirm_duplicate: value
                },
                "confirm_duplicate"
            );

            console.log(`OK: 確認フラグ不正（${label}）`);
        }

        // 確認済みであっても必須項目の検証は省略しない
        await assertValidationError(
            {
                ...minimumData,
                confirm_duplicate: true,
                staff_name: ""
            },
            "staff_name"
        );

        console.log("OK: 確認済み登録時の必須項目検証");

        // 確認済みであっても手帳情報の検証は省略しない
        await assertValidationError(
            {
                ...minimumData,
                confirm_duplicate: true,
                certificates: [
                    {
                        certificate_type: "その他"
                    }
                ]
            },
            "certificates[0].certificate_type"
        );

        console.log("OK: 確認済み登録時の手帳情報検証");

        // 確認済み登録後も、未確認の重複登録は拒否する
        await assertDuplicateError(minimumData);

        console.log("OK: 確認済み登録後の重複拒否");

        // トランザクション検証用の正常な登録データ
        const rollbackData = {
            name: "小林テスト",
            actual_visit_date: "2026-12-11",
            staff_name: "佐藤",
            certificates: [
                {
                    certificate_type: "身体障害者手帳",
                    certificate_grade: "2級"
                },
                {
                    certificate_type: "療育手帳",
                    certificate_grade: "B"
                }
            ]
        };

        // 登録前の件数を保存する
        const beforeRollback = getCounts();

        // 登録前の既存データを保存する
        const beforeRollbackVisitors = db.prepare(`
            SELECT *
            FROM visitors
            ORDER BY id
        `).all();

        const beforeRollbackCertificates = db.prepare(`
            SELECT *
            FROM visitor_certificates
            ORDER BY id
        `).all();

        // 療育手帳の登録時に意図的なエラーを発生させる
        db.exec(`
            CREATE TEMP TRIGGER test_certificate_insert_failure
            BEFORE INSERT ON visitor_certificates
            WHEN NEW.certificate_type = '療育手帳'
            BEGIN
                SELECT RAISE(ABORT, 'テスト用強制エラー');
            END;
        `);

        try {
            const rollbackResult = await request(rollbackData);

            // サーバー内部エラーを確認する
            assert.equal(rollbackResult.status, 500);
            assert.equal(rollbackResult.body.success, false);

            assert.equal(
                rollbackResult.body.error.code,
                "INTERNAL_ERROR"
            );

            console.log("OK: 強制エラー時のHTTP 500");

            // 内部エラーの詳細が公開されていないことを確認する
            assert.equal(
                JSON.stringify(rollbackResult.body)
                    .includes("テスト用強制エラー"),
                false
            );

            console.log("OK: 内部エラー情報の非公開");

            // 親・子テーブルの件数が変化していないことを確認する
            assert.deepEqual(getCounts(), beforeRollback);

            console.log("OK: 親子テーブルのロールバック");

            // 既存データが変更されていないことを確認する
            assert.deepEqual(
                db.prepare(`
                    SELECT *
                    FROM visitors
                    ORDER BY id
                `).all(),
                beforeRollbackVisitors
            );

            assert.deepEqual(
                db.prepare(`
                    SELECT *
                    FROM visitor_certificates
                    ORDER BY id
                `).all(),
                beforeRollbackCertificates
            );

            console.log("OK: ロールバック後の既存データ保持");

            // トランザクションが終了していることを確認する
            assert.equal(db.isTransaction, false);

            console.log("OK: ロールバック後のトランザクション終了");

        } finally {
            // テスト専用トリガーを必ず削除する
            db.exec(`
                DROP TRIGGER IF EXISTS temp.test_certificate_insert_failure;
            `);
        }

        // テスト専用トリガーが削除されていることを確認する
        const remainingTrigger = db.prepare(`
            SELECT name
            FROM sqlite_temp_schema
            WHERE type = 'trigger'
              AND name = ?
        `).get("test_certificate_insert_failure");

        assert.equal(remainingTrigger, undefined);

        console.log("OK: 強制エラー用トリガーの削除");

        // 強制エラーで失敗したデータをそのまま再登録する
        const beforeRecovery = getCounts();

        const recoveryResult = await request(rollbackData);

        assert.equal(recoveryResult.status, 201);

        const recoveryId = recoveryResult.body.data.id;

        assert.deepEqual(recoveryResult.body, {
            success: true,
            data: {
                id: recoveryId,
                message: "見学者情報を登録しました。"
            }
        });

        assert.ok(
            Number.isSafeInteger(recoveryId) && recoveryId > 0
        );

        console.log("OK: ロールバック後の再登録");

        // 再登録された見学者情報を取得する
        const recoveryVisitor = db.prepare(`
            SELECT *
            FROM visitors
            WHERE id = ?
        `).get(recoveryId);

        assert.equal(recoveryVisitor.name, rollbackData.name);

        assert.equal(
            recoveryVisitor.actual_visit_date,
            rollbackData.actual_visit_date
        );

        assert.equal(
            recoveryVisitor.staff_name,
            rollbackData.staff_name
        );

        // 見学者情報が1件だけ増加したことを確認する
        assert.equal(
            getCounts().visitors,
            beforeRecovery.visitors + 1
        );

        console.log("OK: 再登録後の見学者情報の保存");

        // 再登録された手帳情報を取得する
        const recoveryCertificates = db.prepare(`
            SELECT
                visitor_id,
                certificate_type,
                certificate_grade,
                certificate_acquired_month
            FROM visitor_certificates
            WHERE visitor_id = ?
            ORDER BY id
        `).all(recoveryId);

        assert.equal(
            recoveryCertificates.length,
            rollbackData.certificates.length
        );

        for (let i = 0; i < rollbackData.certificates.length; i++) {
            const expected = rollbackData.certificates[i];
            const saved = recoveryCertificates[i];

            assert.equal(saved.visitor_id, recoveryId);

            assert.equal(
                saved.certificate_type,
                expected.certificate_type
            );

            assert.equal(
                saved.certificate_grade,
                expected.certificate_grade
            );

            assert.equal(
                saved.certificate_acquired_month,
                null
            );
        }

        // 親・子テーブルの最終的な登録件数を確認する
        assert.deepEqual(getCounts(), {
            visitors: beforeRecovery.visitors + 1,
            certificates: beforeRecovery.certificates + 2
        });

        console.log("OK: 再登録後の手帳情報の保存・関連付け");

        // 正常登録後にトランザクションが終了していることを確認する
        assert.equal(db.isTransaction, false);

        console.log("OK: 再登録後のトランザクション正常終了");

        // JSON解析段階で拒否されるリクエストを検証する
        const invalidJsonCases = [
            ["不正なJSON構文", '{"name":'],
            ["null", "null"],
            ["文字列", '"テスト"'],
            ["数値", "123"],
            ["boolean", "true"]
        ];

        for (const [label, rawBody] of invalidJsonCases) {
            const before = getCounts();

            const result = await requestRaw(rawBody);

            assert.equal(result.status, 400);

            assert.deepEqual(result.body, {
                success: false,
                error: {
                    code: "INVALID_JSON",
                    message: "JSON形式が正しくありません。"
                }
            });

            assert.deepEqual(getCounts(), before);

            console.log(`OK: JSON解析エラー（${label}）`);
        }

        // サーバー側で管理する項目の指定を拒否する
        const serverManagedFields = [
            ["id", 100],
            ["created_at", "2026-12-01T00:00:00.000Z"],
            ["updated_at", "2026-12-01T00:00:00.000Z"]
        ];

        for (const [field, value] of serverManagedFields) {
            await assertValidationError(
                {
                    ...validData,
                    [field]: value
                },
                field
            );

            console.log(`OK: サーバー管理項目の指定拒否（${field}）`);
        }

        // 全テスト終了時の登録件数を確認する
        assert.deepEqual(getCounts(), {
            visitors: 8,
            certificates: 7
        });

        console.log("OK: 最終登録件数");

        // 外部キー制約が有効であることを確認する
        const foreignKeys = db.prepare(
            "PRAGMA foreign_keys"
        ).get();

        assert.equal(foreignKeys.foreign_keys, 1);

        console.log("OK: 外部キー制約の有効化");

        // 外部キー制約に違反するデータがないことを確認する
        const foreignKeyViolations = db.prepare(
            "PRAGMA foreign_key_check"
        ).all();

        assert.equal(foreignKeyViolations.length, 0);

        console.log("OK: 外部キーの整合性");

        // DB全体の整合性を確認する
        const integrityResult = db.prepare(
            "PRAGMA integrity_check"
        ).get();

        assert.equal(integrityResult.integrity_check, "ok");

        console.log("OK: DBの整合性");

        // 未終了のトランザクションがないことを確認する
        assert.equal(db.isTransaction, false);

        console.log("OK: 最終トランザクション終了");

        console.log("見学者新規登録APIの全検証に成功しました。");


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
