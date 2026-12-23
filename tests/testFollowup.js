const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");
const {
    createTestDatabase
} = require("./helpers/createTestDatabase");
const { getTodayJst } = require("../src/utils/date");

// テスト対象の5テーブル
const tables = [
    "visitors",
    "visitor_certificates",
    "surveys",
    "survey_employment_types",
    "followup_histories"
];

// 対応方法の定義値
const contactMethods = [
    "電話",
    "メール",
    "対面",
    "その他"
];

const emptyHistory = {
    contact_date: null,
    contact_method: null,
    staff_name: null,
    content: null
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
        const contactDate = shiftDate(visitDate, 2);
        const beforeVisit = shiftDate(visitDate, -1);
        const tomorrow = shiftDate(today, 1);
        const futureDate = shiftDate(today, 5);

        const baseHistory = {
            contact_date: contactDate,
            contact_method: "電話",
            staff_name: "テスト担当者",
            content: "支援について連絡した。"
        };

        const followupPath = id => `/${id}/followup`;

        const historyPath =
            id => `/${id}/followup-histories`;

        // APIへリクエストを送信する
        async function request(method, path, data, raw = false) {
            const options = { method };

            if (data !== undefined) {
                options.headers = {
                    "Content-Type": "application/json"
                };

                options.body = raw
                    ? data
                    : JSON.stringify(data);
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

        // 全テーブルの状態を通常のオブジェクトとして取得する
        function getDatabaseSnapshot() {
            return Object.fromEntries(
                tables.map(table => [
                    table,
                    db.prepare(`
                        SELECT *
                        FROM ${table}
                        ORDER BY id
                    `).all().map(row => ({ ...row }))
                ])
            );
        }

        function getVisitor(visitorId) {
            return getDatabaseSnapshot().visitors.find(
                row => row.id === visitorId
            );
        }

        function getHistories(visitorId) {
            return getDatabaseSnapshot()
                .followup_histories.filter(
                    row => row.visitor_id === visitorId
                );
        }

        // テストグループの実行と成功件数の集計
        async function test(label, callback) {
            await callback();

            passed++;
            console.log(`OK: ${label}`);
        }

        // UTCのISO8601形式と実行時刻を確認する
        function assertTimestamp(value, start, end) {
            const timestamp = Date.parse(value);

            assert.equal(
                new Date(value).toISOString(),
                value
            );

            assert.ok(timestamp >= start);
            assert.ok(timestamp <= end);
        }

        // テスト用見学者を登録する
        async function createVisitor(label) {
            const result = await request("POST", "", {
                name: `追客テスト利用者${label}`,
                actual_visit_date: visitDate,
                staff_name: "テスト担当者",
                next_followup_date: futureDate,
                remarks: "データ保全確認用",
                certificates: [
                    {
                        certificate_type: "身体障害者手帳"
                    }
                ]
            });

            assert.equal(result.status, 201);
            assert.equal(result.body.success, true);

            return result.body.data.id;
        }

        // 保全確認用のアンケートを登録する
        async function createSurvey(visitorId) {
            const result = await request(
                "POST",
                `/${visitorId}/survey`,
                {
                    response_date: visitDate,
                    employment_types: ["正社員"],
                    comments: "保全確認用アンケート"
                }
            );

            assert.equal(result.status, 201);
            assert.equal(result.body.success, true);
        }

        // 既存履歴・並び順確認用のデータを準備する
        function seedHistory(
            visitorId,
            date,
            timestamp,
            content
        ) {
            const result = db.prepare(`
                INSERT INTO followup_histories (
                    visitor_id,
                    contact_date,
                    contact_method,
                    staff_name,
                    content,
                    created_at,
                    updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
                visitorId,
                date,
                "電話",
                "テスト担当者",
                content,
                timestamp,
                timestamp
            );

            return result.lastInsertRowid;
        }

        // 予定日の正常応答・保存内容・対象外データを検証する
        async function assertPatch(
            visitorId,
            value,
            expected = value
        ) {
            const before = getDatabaseSnapshot();
            const start = Date.now();

            const result = await request(
                "PATCH",
                followupPath(visitorId),
                {
                    next_followup_date: value
                }
            );

            const end = Date.now();

            assert.equal(result.status, 200);

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    id: visitorId,
                    next_followup_date: expected,
                    message: "次回対応予定日を更新しました。"
                }
            });

            const after = getDatabaseSnapshot();

            const saved = after.visitors.find(
                row => row.id === visitorId
            );

            assert.ok(saved);

            assertTimestamp(
                saved.updated_at,
                start,
                end
            );

            // 予定日と更新日時だけが変化していること
            const expectedSnapshot = {
                ...before,
                visitors: before.visitors.map(row =>
                    row.id === visitorId
                        ? {
                            ...row,
                            next_followup_date: expected,
                            updated_at: saved.updated_at
                        }
                        : row
                )
            };

            assert.deepEqual(
                after,
                expectedSnapshot
            );

            assert.equal(db.isTransaction, false);

            return saved;
        }

        // 追客履歴の正常応答・保存内容・対象外データを検証する
        async function assertHistory(
            visitorId,
            data,
            expected = { ...emptyHistory, ...data }
        ) {
            const before = getDatabaseSnapshot();
            const start = Date.now();

            const result = await request(
                "POST",
                historyPath(visitorId),
                data
            );

            const end = Date.now();

            assert.equal(result.status, 201);
            assert.equal(result.body.success, true);

            const historyId = result.body.data.id;

            assert.ok(
                Number.isSafeInteger(historyId)
                && historyId > 0
            );

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    id: historyId,
                    visitor_id: visitorId,
                    message: "追客履歴を登録しました。"
                }
            });

            const after = getDatabaseSnapshot();

            assert.equal(
                after.followup_histories.length,
                before.followup_histories.length + 1
            );

            const saved = after.followup_histories.find(
                row => row.id === historyId
            );

            assert.ok(saved);

            assert.deepEqual(saved, {
                id: historyId,
                visitor_id: visitorId,
                ...expected,
                created_at: saved.created_at,
                updated_at: saved.updated_at
            });

            assert.equal(
                saved.created_at,
                saved.updated_at
            );

            assertTimestamp(
                saved.created_at,
                start,
                end
            );

            // 新規履歴以外の全データが変化していないこと
            assert.deepEqual(
                {
                    ...after,
                    followup_histories:
                        after.followup_histories.filter(
                            row => row.id !== historyId
                        )
                },
                before
            );

            assert.equal(db.isTransaction, false);

            return saved;
        }

        // 異常レスポンスとDB不変を検証する
        async function assertRejected(
            method,
            path,
            data,
            expectedStatus,
            expectedCode,
            expectedField,
            raw = false
        ) {
            const before = getDatabaseSnapshot();

            const result = await request(
                method,
                path,
                data,
                raw
            );

            assert.equal(
                result.status,
                expectedStatus
            );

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

            if (expectedCode === "FOLLOWUP_EMPTY") {
                assert.equal(
                    result.body.error.message,
                    "対応日・対応方法・対応担当者・対応内容のいずれかを入力してください。"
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

        // 詳細取得APIの履歴内容と並び順を検証する
        async function assertDetail(visitorId) {
            const result = await request(
                "GET",
                `/${visitorId}`
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);

            assert.equal(
                result.body.data.visitor.next_followup_date,
                getVisitor(visitorId).next_followup_date
            );

            const expected = getHistories(visitorId).sort(
                (a, b) => {
                    // 対応日がnullの履歴は末尾
                    if (
                        a.contact_date === null &&
                        b.contact_date !== null
                    ) {
                        return 1;
                    }

                    if (
                        a.contact_date !== null &&
                        b.contact_date === null
                    ) {
                        return -1;
                    }

                    // 対応日の降順
                    if (a.contact_date !== b.contact_date) {
                        return b.contact_date.localeCompare(
                            a.contact_date
                        );
                    }

                    // 登録日時の降順・同時刻はID降順
                    return (
                        Date.parse(b.created_at) -
                        Date.parse(a.created_at)
                    ) || b.id - a.id;
                }
            );

            assert.deepEqual(
                result.body.data.followup_histories,
                expected
            );

            for (const history of expected) {
                assert.equal(
                    new Date(history.created_at).toISOString(),
                    history.created_at
                );

                assert.equal(
                    new Date(history.updated_at).toISOString(),
                    history.updated_at
                );
            }

            return result.body.data;
        }

        // テスト用トリガーによる強制エラーを検証する
        async function assertForcedFailure(
            triggerSql,
            method,
            path,
            data
        ) {
            db.exec(triggerSql);

            try {
                await assertRejected(
                    method,
                    path,
                    data,
                    500,
                    "INTERNAL_ERROR"
                );

            } finally {
                db.exec(`
                    DROP TRIGGER IF EXISTS
                    temp.test_followup_failure;
                `);
            }

            const trigger = db.prepare(`
                SELECT name
                FROM sqlite_temp_master
                WHERE type = 'trigger'
                    AND name = ?
            `).get("test_followup_failure");

            assert.equal(trigger, undefined);
        }

        // ===== テスト環境の準備 =====

        assert.equal(
            db.prepare("PRAGMA foreign_keys")
                .get().foreign_keys,
            1
        );

        const targetVisitorId =
            await createVisitor("対象");

        const otherVisitorId =
            await createVisitor("保全");

        // 日付競合を独立して検証する見学者
        const ruleVisitorId =
            await createVisitor("日付整合性");

        // 対象と対象外の両方に関連データを用意する
        await createSurvey(targetVisitorId);
        await createSurvey(otherVisitorId);

        const olderTimestamp =
            `${shiftDate(today, -2)}T00:00:00.000Z`;

        const newerTimestamp =
            `${shiftDate(today, -1)}T00:00:00.000Z`;

        seedHistory(
            targetVisitorId,
            visitDate,
            olderTimestamp,
            "対象見学者の既存履歴"
        );

        // 対応日・登録日時・IDの並び順を区別できるデータ
        const orderA = seedHistory(
            otherVisitorId,
            visitDate,
            newerTimestamp,
            "並び順A"
        );

        const orderB = seedHistory(
            otherVisitorId,
            visitDate,
            newerTimestamp,
            "並び順B"
        );

        const orderC = seedHistory(
            otherVisitorId,
            visitDate,
            olderTimestamp,
            "並び順C"
        );

        const orderD = seedHistory(
            otherVisitorId,
            null,
            newerTimestamp,
            "並び順D：対応日なし"
        );

        const orderE = seedHistory(
            otherVisitorId,
            contactDate,
            olderTimestamp,
            "並び順E：新しい対応日"
        );

        const initialSnapshot = getDatabaseSnapshot();

        assert.equal(initialSnapshot.visitors.length, 3);
        assert.equal(
            initialSnapshot.visitor_certificates.length,
            3
        );
        assert.equal(initialSnapshot.surveys.length, 2);
        assert.equal(
            initialSnapshot.survey_employment_types.length,
            2
        );
        assert.equal(
            initialSnapshot.followup_histories.length,
            6
        );

        console.log("OK: テスト環境の準備");

        // ===== A：次回対応予定日の更新 =====

        // A-01：過去日・当日・未来日の設定
        await test(
            "A-01 過去日・当日・未来日の設定",
            async () => {
                for (const date of [
                    beforeVisit,
                    today,
                    futureDate
                ]) {
                    await assertPatch(
                        targetVisitorId,
                        date
                    );
                }

                // 同じ予定日を再指定しても成功する
                await assertPatch(
                    targetVisitorId,
                    futureDate
                );

                // 日付前後の空白は正規化する
                await assertPatch(
                    targetVisitorId,
                    ` ${futureDate} `,
                    futureDate
                );
            }
        );

        // A-02：nullによる予定日解除
        await test(
            "A-02 nullによる予定日解除",
            async () => {
                await assertPatch(
                    targetVisitorId,
                    null
                );

                assert.equal(
                    getVisitor(targetVisitorId)
                        .next_followup_date,
                    null
                );
            }
        );

        // A-03：必須キー不足・未知キー・不正構造
        await test(
            "A-03 必須キー不足・未知キー・不正構造",
            async () => {
                await assertRejected(
                    "PATCH",
                    followupPath(targetVisitorId),
                    {},
                    400,
                    "VALIDATION_ERROR",
                    "next_followup_date"
                );

                for (const field of [
                    "name",
                    "id",
                    "updated_at",
                    "unknown_field"
                ]) {
                    await assertRejected(
                        "PATCH",
                        followupPath(targetVisitorId),
                        {
                            next_followup_date: futureDate,
                            [field]: "不正な指定"
                        },
                        400,
                        "VALIDATION_ERROR",
                        field
                    );
                }

                await assertRejected(
                    "PATCH",
                    followupPath(targetVisitorId),
                    [],
                    400,
                    "VALIDATION_ERROR",
                    "body"
                );

                // 不正JSON
                await assertRejected(
                    "PATCH",
                    followupPath(targetVisitorId),
                    '{"next_followup_date":',
                    400,
                    "INVALID_JSON",
                    undefined,
                    true
                );
            }
        );

        // A-04：日付形式・型・空文字の不正
        await test(
            "A-04 日付形式・型・空文字の不正",
            async () => {
                const invalidDates = [
                    "2026-02-30",
                    "2026/12/24",
                    "2026-1-1",
                    "",
                    "   ",
                    "　",
                    123,
                    true,
                    [],
                    {}
                ];

                for (const value of invalidDates) {
                    await assertRejected(
                        "PATCH",
                        followupPath(targetVisitorId),
                        {
                            next_followup_date: value
                        },
                        400,
                        "VALIDATION_ERROR",
                        "next_followup_date"
                    );
                }
            }
        );

        // A-05：不正ID・見学者不存在
        await test(
            "A-05 不正ID・見学者不存在",
            async () => {
                const data = {
                    next_followup_date: futureDate
                };

                for (const id of [
                    "0",
                    "-1",
                    "abc",
                    "9007199254740992"
                ]) {
                    await assertRejected(
                        "PATCH",
                        followupPath(id),
                        data,
                        400,
                        "VALIDATION_ERROR",
                        "id"
                    );
                }

                await assertRejected(
                    "PATCH",
                    followupPath(999999),
                    data,
                    404,
                    "NOT_FOUND"
                );
            }
        );

        // ===== B：追客履歴登録 =====

        // B-01：4項目それぞれの単独入力
        await test(
            "B-01 4項目それぞれの単独入力",
            async () => {
                for (const [field, value] of Object.entries(
                    baseHistory
                )) {
                    const saved = await assertHistory(
                        targetVisitorId,
                        {
                            [field]: value
                        }
                    );

                    // 見学者IDと履歴IDの混同を検出する
                    assert.notEqual(
                        saved.id,
                        targetVisitorId
                    );
                }
            }
        );

        // B-02：全項目・複数履歴の登録
        await test(
            "B-02 全項目・複数履歴の登録",
            async () => {
                const first = await assertHistory(
                    targetVisitorId,
                    baseHistory
                );

                const second = await assertHistory(
                    targetVisitorId,
                    baseHistory
                );

                assert.notEqual(
                    first.id,
                    second.id
                );

                assert.equal(
                    first.visitor_id,
                    second.visitor_id
                );

                assert.ok(second.id > first.id);
            }
        );

        // B-03：全空欄・空白のみ・null
        await test(
            "B-03 全空欄・空白のみ・null",
            async () => {
                const emptyCases = [
                    {},
                    emptyHistory,
                    {
                        contact_date: "",
                        contact_method: "",
                        staff_name: "",
                        content: ""
                    },
                    {
                        contact_date: "   ",
                        contact_method: "　",
                        staff_name: "\t",
                        content: "\n"
                    },
                    {
                        content: "   "
                    }
                ];

                for (const data of emptyCases) {
                    await assertRejected(
                        "POST",
                        historyPath(targetVisitorId),
                        data,
                        400,
                        "FOLLOWUP_EMPTY"
                    );
                }
            }
        );

        // B-04：不正構造・未定義キー
        await test(
            "B-04 不正構造・未定義キー",
            async () => {
                await assertRejected(
                    "POST",
                    historyPath(targetVisitorId),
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
                    "next_followup_date",
                    "unknown_field"
                ];

                for (const field of forbiddenKeys) {
                    await assertRejected(
                        "POST",
                        historyPath(targetVisitorId),
                        {
                            ...baseHistory,
                            [field]: "不正な指定"
                        },
                        400,
                        "VALIDATION_ERROR",
                        field
                    );
                }

                await assertRejected(
                    "POST",
                    historyPath(targetVisitorId),
                    '{"content":',
                    400,
                    "INVALID_JSON",
                    undefined,
                    true
                );
            }
        );

        // B-05：対応日の境界値・不正日付
        await test(
            "B-05 対応日の境界値・不正日付",
            async () => {
                for (const date of [
                    visitDate,
                    today,
                    null
                ]) {
                    await assertHistory(
                        targetVisitorId,
                        {
                            ...baseHistory,
                            contact_date: date
                        }
                    );
                }

                for (const date of [
                    beforeVisit,
                    tomorrow,
                    "2026-02-30",
                    "2026/12/23",
                    123
                ]) {
                    await assertRejected(
                        "POST",
                        historyPath(targetVisitorId),
                        {
                            ...baseHistory,
                            contact_date: date
                        },
                        400,
                        "VALIDATION_ERROR",
                        "contact_date"
                    );
                }
            }
        );

        // B-06：対応方法の定義値・不正値
        await test(
            "B-06 対応方法の定義値・不正値",
            async () => {
                for (const method of contactMethods) {
                    await assertHistory(
                        targetVisitorId,
                        {
                            contact_method: method
                        }
                    );
                }

                for (const method of [
                    "FAX",
                    "訪問",
                    123,
                    true,
                    []
                ]) {
                    await assertRejected(
                        "POST",
                        historyPath(targetVisitorId),
                        {
                            ...baseHistory,
                            contact_method: method
                        },
                        400,
                        "VALIDATION_ERROR",
                        "contact_method"
                    );
                }
            }
        );

        // B-07：文字数・型・正規化
        await test(
            "B-07 文字数・型・正規化",
            async () => {
                // 文字数上限
                await assertHistory(
                    targetVisitorId,
                    {
                        staff_name: "あ".repeat(50),
                        content: "あ".repeat(1000)
                    }
                );

                const limits = {
                    staff_name: 50,
                    content: 1000
                };

                for (const [field, limit] of Object.entries(
                    limits
                )) {
                    for (const value of [
                        "あ".repeat(limit + 1),
                        123,
                        {},
                        "\0"
                    ]) {
                        await assertRejected(
                            "POST",
                            historyPath(targetVisitorId),
                            {
                                ...baseHistory,
                                [field]: value
                            },
                            400,
                            "VALIDATION_ERROR",
                            field
                        );
                    }
                }

                // 前後の空白と未入力値を正規化する
                await assertHistory(
                    targetVisitorId,
                    {
                        contact_date: ` ${contactDate} `,
                        contact_method: " 電話 ",
                        staff_name: "　",
                        content: "  支援について連絡した。  "
                    },
                    {
                        contact_date: contactDate,
                        contact_method: "電話",
                        staff_name: null,
                        content: "支援について連絡した。"
                    }
                );

                await assertHistory(
                    targetVisitorId,
                    {
                        contact_date: "   ",
                        contact_method: "",
                        staff_name: " テスト担当者 ",
                        content: null
                    },
                    {
                        ...emptyHistory,
                        staff_name: "テスト担当者"
                    }
                );
            }
        );

        // B-08：不正ID・見学者不存在
        await test(
            "B-08 不正ID・見学者不存在",
            async () => {
                for (const id of [
                    "0",
                    "-1",
                    "abc",
                    "9007199254740992"
                ]) {
                    await assertRejected(
                        "POST",
                        historyPath(id),
                        baseHistory,
                        400,
                        "VALIDATION_ERROR",
                        "id"
                    );
                }

                await assertRejected(
                    "POST",
                    historyPath(999999),
                    baseHistory,
                    404,
                    "NOT_FOUND"
                );
            }
        );

        // ===== C：データ保全・既存API連携 =====

        // C-01：予定日更新時のデータ保全
        await test(
            "C-01 予定日更新時のデータ保全",
            async () => {
                // 更新日時の変化を確実に検証するための初期値
                db.prepare(`
                    UPDATE visitors
                    SET updated_at = ?
                    WHERE id = ?
                `).run(
                    olderTimestamp,
                    targetVisitorId
                );

                const before = getVisitor(targetVisitorId);

                const saved = await assertPatch(
                    targetVisitorId,
                    futureDate
                );

                assert.equal(
                    saved.created_at,
                    before.created_at
                );

                assert.notEqual(
                    saved.updated_at,
                    before.updated_at
                );

                // 解除時にも関連データを維持する
                await assertPatch(
                    targetVisitorId,
                    null
                );

                await assertPatch(
                    targetVisitorId,
                    futureDate
                );
            }
        );

        // C-02：履歴登録時のデータ保全
        await test(
            "C-02 履歴登録時のデータ保全",
            async () => {
                const before = getVisitor(targetVisitorId);

                const historiesBefore =
                    getHistories(targetVisitorId);

                const saved = await assertHistory(
                    targetVisitorId,
                    {
                        ...baseHistory,
                        content: "予定日保全確認用の履歴"
                    }
                );

                assert.deepEqual(
                    getVisitor(targetVisitorId),
                    before
                );

                assert.equal(
                    getVisitor(targetVisitorId)
                        .next_followup_date,
                    futureDate
                );

                assert.deepEqual(
                    getHistories(targetVisitorId).filter(
                        row => row.id !== saved.id
                    ),
                    historiesBefore
                );
            }
        );

        // C-03：一覧・詳細取得APIとの連携
        await test(
            "C-03 一覧・詳細取得APIとの連携",
            async () => {
                const list = await request(
                    "GET",
                    ""
                );

                assert.equal(list.status, 200);
                assert.equal(list.body.success, true);

                const target = list.body.data.items.find(
                    row => row.id === targetVisitorId
                );

                assert.ok(target);

                assert.equal(
                    target.next_followup_date,
                    futureDate
                );

                await assertDetail(targetVisitorId);

                const otherDetail =
                    await assertDetail(otherVisitorId);

                // 対応日・登録日時・IDの優先順位を確認する
                assert.deepEqual(
                    otherDetail.followup_histories.map(
                        row => row.id
                    ),
                    [
                        orderE,
                        orderB,
                        orderA,
                        orderC,
                        orderD
                    ]
                );

                // 履歴がない見学者は空配列を返す
                const emptyDetail =
                    await assertDetail(ruleVisitorId);

                assert.deepEqual(
                    emptyDetail.followup_histories,
                    []
                );

                // 予定日解除が一覧・詳細にも反映される
                await assertPatch(
                    targetVisitorId,
                    null
                );

                const clearedList = await request(
                    "GET",
                    ""
                );

                assert.equal(clearedList.status, 200);

                assert.equal(
                    clearedList.body.data.items.find(
                        row => row.id === targetVisitorId
                    ).next_followup_date,
                    null
                );

                await assertDetail(targetVisitorId);

                // 後続テスト用に予定日を設定する
                await assertPatch(
                    targetVisitorId,
                    futureDate
                );
            }
        );

        // C-04：見学者更新APIとの日付整合性
        await test(
            "C-04 見学者更新APIとの日付整合性",
            async () => {
                // アンケートの影響を除外する
                assert.equal(
                    getDatabaseSnapshot().surveys.some(
                        row => row.visitor_id === ruleVisitorId
                    ),
                    false
                );

                const nullHistory = await assertHistory(
                    ruleVisitorId,
                    {
                        contact_date: null,
                        content: "対応日未入力の履歴"
                    }
                );

                const detail =
                    await assertDetail(ruleVisitorId);

                const {
                    id,
                    created_at,
                    updated_at,
                    ...visitorData
                } = detail.visitor;

                const changedVisitDate =
                    shiftDate(visitDate, 1);

                // 対応日がnullの履歴は見学日変更を妨げない
                const updated = await request(
                    "PUT",
                    `/${ruleVisitorId}`,
                    {
                        ...visitorData,
                        actual_visit_date: changedVisitDate
                    }
                );

                assert.equal(updated.status, 200);
                assert.equal(updated.body.success, true);

                assert.equal(
                    getVisitor(ruleVisitorId)
                        .actual_visit_date,
                    changedVisitDate
                );

                assert.deepEqual(
                    getHistories(ruleVisitorId),
                    [nullHistory]
                );

                // 変更後の見学日と同日の対応履歴を登録する
                await assertHistory(
                    ruleVisitorId,
                    {
                        contact_date: changedVisitDate,
                        contact_method: "メール"
                    }
                );

                // 対応日より後への見学日変更を拒否する
                await assertRejected(
                    "PUT",
                    `/${ruleVisitorId}`,
                    {
                        ...visitorData,
                        actual_visit_date:
                            shiftDate(changedVisitDate, 1)
                    },
                    409,
                    "VISIT_DATE_CONFLICT"
                );

                assert.equal(
                    getVisitor(ruleVisitorId)
                        .actual_visit_date,
                    changedVisitDate
                );
            }
        );

        // ===== D：原子性・正常復帰・DB整合性 =====

        // D-01：PATCH強制エラー・正常復帰
        await test(
            "D-01 PATCH強制エラー・正常復帰",
            async () => {
                const failureDate =
                    shiftDate(today, 10);

                const before = getVisitor(targetVisitorId);

                assert.notEqual(
                    before.next_followup_date,
                    failureDate
                );

                const triggerSql = `
                    CREATE TEMP TRIGGER test_followup_failure
                    AFTER UPDATE OF next_followup_date
                    ON visitors
                    WHEN NEW.next_followup_date = '${failureDate}'
                    BEGIN
                        SELECT RAISE(
                            ABORT,
                            'テスト用予定日更新エラー'
                        );
                    END;
                `;

                await assertForcedFailure(
                    triggerSql,
                    "PATCH",
                    followupPath(targetVisitorId),
                    {
                        next_followup_date: failureDate
                    }
                );

                assert.deepEqual(
                    getVisitor(targetVisitorId),
                    before
                );

                // トリガー削除後に同じ内容で再実行する
                await assertPatch(
                    targetVisitorId,
                    failureDate
                );
            }
        );

        // D-02：POST強制エラー・正常復帰
        await test(
            "D-02 POST強制エラー・正常復帰",
            async () => {
                const data = {
                    ...baseHistory,
                    content: "強制エラー検証用の履歴"
                };

                const before =
                    getHistories(targetVisitorId);

                const triggerSql = `
                    CREATE TEMP TRIGGER test_followup_failure
                    AFTER INSERT ON followup_histories
                    WHEN NEW.content = '強制エラー検証用の履歴'
                    BEGIN
                        SELECT RAISE(
                            ABORT,
                            'テスト用追客履歴登録エラー'
                        );
                    END;
                `;

                await assertForcedFailure(
                    triggerSql,
                    "POST",
                    historyPath(targetVisitorId),
                    data
                );

                assert.deepEqual(
                    getHistories(targetVisitorId),
                    before
                );

                // トリガー削除後に同じ内容で再実行する
                await assertHistory(
                    targetVisitorId,
                    data
                );

                assert.equal(
                    getHistories(targetVisitorId).length,
                    before.length + 1
                );

                await assertDetail(targetVisitorId);
            }
        );

        // D-03：DB整合性・外部キー確認
        await test(
            "D-03 DB整合性・外部キー確認",
            async () => {
                assert.equal(
                    db.prepare("PRAGMA foreign_keys")
                        .get().foreign_keys,
                    1
                );

                // 存在しない見学者への履歴登録をDBも拒否する
                const before = getDatabaseSnapshot();

                assert.throws(() => {
                    db.prepare(`
                        INSERT INTO followup_histories (
                            visitor_id,
                            content
                        )
                        VALUES (?, ?)
                    `).run(
                        999999,
                        "外部キー制約確認用"
                    );
                }, /FOREIGN KEY constraint failed/);

                assert.deepEqual(
                    getDatabaseSnapshot(),
                    before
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

                // 他の見学者の関連データは最後まで変化していない
                assert.deepEqual(
                    getVisitor(otherVisitorId),
                    initialSnapshot.visitors.find(
                        row => row.id === otherVisitorId
                    )
                );

                assert.deepEqual(
                    getHistories(otherVisitorId),
                    initialSnapshot.followup_histories.filter(
                        row => row.visitor_id === otherVisitorId
                    )
                );

                const finalSnapshot =
                    getDatabaseSnapshot();

                assert.equal(
                    finalSnapshot.visitors.length,
                    3
                );

                assert.equal(
                    finalSnapshot.visitor_certificates.length,
                    3
                );

                assert.deepEqual(
                    finalSnapshot.surveys,
                    initialSnapshot.surveys
                );

                assert.deepEqual(
                    finalSnapshot.survey_employment_types,
                    initialSnapshot.survey_employment_types
                );

                assert.equal(
                    finalSnapshot.followup_histories.length,
                    26
                );

                console.log(
                    "DB整合性：ok・外部キー違反0件"
                );
            }
        );

        // 予定した全テストが実行されたことを確認する
        assert.equal(passed, 20);

        console.log(`機能テスト成功: ${passed}/20`);
        console.log("追客関連APIの全機能テストに成功しました。");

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
