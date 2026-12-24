const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");

const {
    createTestDatabase
} = require("./helpers/createTestDatabase");

const {
    createVisitorRepository
} = require("../src/repositories/visitorRepository");

const {
    getTodayJst,
    getCurrentMonthJst
} = require("../src/utils/date");

// テスト対象の5テーブル
const tables = [
    "visitors",
    "visitor_certificates",
    "surveys",
    "survey_employment_types",
    "followup_histories"
];

// 基準日から指定日数だけ移動する
function shiftDate(date, days) {
    const value = new Date(`${date}T00:00:00.000Z`);

    value.setUTCDate(
        value.getUTCDate() + days
    );

    return value.toISOString().slice(0, 10);
}

// 集計検証用の見学者データを登録する
function seedVisitor(
    db,
    name,
    visitDate,
    timestampDate = visitDate
) {
    const timestamp =
        `${timestampDate}T00:00:00.000Z`;

    return db.prepare(`
        INSERT INTO visitors (
            name,
            actual_visit_date,
            staff_name,
            created_at,
            updated_at
        )
        VALUES (?, ?, ?, ?, ?)
    `).run(
        name,
        visitDate,
        "テスト担当者",
        timestamp,
        timestamp
    ).lastInsertRowid;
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
            `http://127.0.0.1:${server.address().port}/api`;

        // 同一の基準時刻から日付と年月を生成する
        const now = new Date();
        const today = getTodayJst(now);
        const currentMonth = getCurrentMonthJst(now);

        const monthStart = `${currentMonth}-01`;

        const previousMonthEnd =
            shiftDate(monthStart, -1);

        const previousYearSameMonth =
            `${Number(currentMonth.slice(0, 4)) - 1}` +
            `-${currentMonth.slice(5, 7)}-01`;

        // HTTPリクエストを送信する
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

        // テスト成功グループ数を集計する
        async function test(label, callback) {
            await callback();

            passed++;
            console.log(`OK: ${label}`);
        }

        // 集計レスポンスとDB不変を検証する
        async function assertSummary(
            totalCount,
            monthlyCount
        ) {
            const before = getDatabaseSnapshot();

            const result = await request(
                "GET",
                "/summary"
            );

            assert.equal(result.status, 200);

            assert.deepEqual(result.body, {
                success: true,
                data: {
                    total_count: totalCount,
                    monthly_visit_count: monthlyCount
                }
            });

            assert.ok(
                Number.isSafeInteger(
                    result.body.data.total_count
                )
            );

            assert.ok(
                Number.isSafeInteger(
                    result.body.data.monthly_visit_count
                )
            );

            assert.deepEqual(
                getDatabaseSnapshot(),
                before
            );

            assert.equal(db.isTransaction, false);
        }

        // 不正クエリの拒否とDB不変を検証する
        async function assertRejectedQuery(
            query,
            field
        ) {
            const before = getDatabaseSnapshot();

            const result = await request(
                "GET",
                `/summary?${query}`
            );

            assert.equal(result.status, 400);
            assert.equal(result.body.success, false);

            assert.equal(
                result.body.error.code,
                "VALIDATION_ERROR"
            );

            assert.ok(
                Object.hasOwn(
                    result.body.error.field_errors,
                    field
                )
            );

            assert.deepEqual(
                getDatabaseSnapshot(),
                before
            );

            assert.equal(db.isTransaction, false);
        }

        // ===== テスト環境の準備 =====

        assert.equal(
            db.prepare("PRAGMA foreign_keys")
                .get().foreign_keys,
            1
        );

        for (const rows of Object.values(
            getDatabaseSnapshot()
        )) {
            assert.equal(rows.length, 0);
        }

        console.log("OK: テスト環境の準備");

        // ===== A：簡易集計API =====

        // A-01：登録者0件
        await test(
            "A-01 登録者0件",
            async () => {
                await assertSummary(0, 0);
            }
        );

        let targetVisitorId;

        // A-02：全件・当月・対象月外
        await test(
            "A-02 全件・当月・対象月外",
            async () => {
                // 当月の月初
                targetVisitorId = seedVisitor(
                    db,
                    "集計対象A",
                    monthStart,
                    previousMonthEnd
                );

                // 当月の当日
                seedVisitor(
                    db,
                    "集計対象B",
                    today
                );

                // 前月の月末
                seedVisitor(
                    db,
                    "集計対象C",
                    previousMonthEnd,
                    today
                );

                // 前年の同じ月
                seedVisitor(
                    db,
                    "集計対象D",
                    previousYearSameMonth,
                    today
                );

                // 登録日時ではなく見学日を集計する
                await assertSummary(4, 2);
            }
        );

        // A-03：月初・月末・年またぎ・JST境界
        await test(
            "A-03 月初・月末・年またぎ・JST境界",
            async () => {
                // 日本時間の年・月の境界を検証する
                const boundaryCases = [
                    [
                        "2025-12-31T14:59:59.999Z",
                        "2025-12"
                    ],
                    [
                        "2025-12-31T15:00:00.000Z",
                        "2026-01"
                    ],
                    [
                        "2026-01-31T14:59:59.999Z",
                        "2026-01"
                    ],
                    [
                        "2026-01-31T15:00:00.000Z",
                        "2026-02"
                    ]
                ];

                for (const [timestamp, expected] of
                    boundaryCases
                ) {
                    assert.equal(
                        getCurrentMonthJst(
                            new Date(timestamp)
                        ),
                        expected
                    );
                }

                // 固定年月のSQL検証は別のDBで行う
                const boundaryDb = createTestDatabase();

                try {
                    const repository =
                        createVisitorRepository(
                            boundaryDb
                        );

                    const dates = [
                        "2025-12-31",
                        "2026-01-01",
                        "2026-01-31",
                        "2026-02-01",
                        "2025-01-15"
                    ];

                    dates.forEach((date, index) => {
                        seedVisitor(
                            boundaryDb,
                            `月境界テスト${index}`,
                            date
                        );
                    });

                    const expectedCounts = [
                        ["2025-12", 1],
                        ["2026-01", 2],
                        ["2026-02", 1],
                        ["2025-01", 1],
                        ["2026-03", 0]
                    ];

                    for (const [month, count] of
                        expectedCounts
                    ) {
                        assert.deepEqual(
                            {
                                ...repository.getSummary(
                                    month
                                )
                            },
                            {
                                total_count: 5,
                                monthly_visit_count: count
                            }
                        );
                    }

                    assert.equal(
                        boundaryDb.isTransaction,
                        false
                    );

                } finally {
                    boundaryDb.close();
                }

                // HTTPテスト側の集計には影響しない
                await assertSummary(4, 2);
            }
        );

        // A-04：検索条件からの独立性・不正クエリ
        await test(
            "A-04 検索条件からの独立性・不正クエリ",
            async () => {
                const keyword =
                    encodeURIComponent("集計対象A");

                const list = await request(
                    "GET",
                    `/visitors?keyword=${keyword}`
                );

                assert.equal(list.status, 200);
                assert.equal(list.body.success, true);
                assert.equal(list.body.data.count, 1);

                assert.equal(
                    list.body.data.items[0].id,
                    targetVisitorId
                );

                // 一覧が1件でも集計対象は全件
                await assertSummary(4, 2);

                const invalidQueries = [
                    ["keyword=テスト", "keyword"],
                    [
                        `visit_date=${today}`,
                        "visit_date"
                    ],
                    ["unknown_field=1", "unknown_field"],
                    ["keyword=", "keyword"]
                ];

                for (const [query, field] of
                    invalidQueries
                ) {
                    await assertRejectedQuery(
                        query,
                        field
                    );
                }

                await assertSummary(4, 2);
            }
        );

        // A-05：見学者登録・更新・削除との連携
        await test(
            "A-05 見学者登録・更新・削除との連携",
            async () => {
                const created = await request(
                    "POST",
                    "/visitors",
                    {
                        name: "集計連携テスト利用者",
                        actual_visit_date: today,
                        staff_name: "テスト担当者",
                        certificates: []
                    }
                );

                assert.equal(created.status, 201);
                assert.equal(created.body.success, true);

                const visitorId = created.body.data.id;

                // 当月の見学者が1人増える
                await assertSummary(5, 3);

                const detail = await request(
                    "GET",
                    `/visitors/${visitorId}`
                );

                assert.equal(detail.status, 200);
                assert.equal(detail.body.success, true);

                const {
                    id,
                    created_at,
                    updated_at,
                    ...visitorData
                } = detail.body.data.visitor;

                // 見学日を前月へ変更する
                const updated = await request(
                    "PUT",
                    `/visitors/${visitorId}`,
                    {
                        ...visitorData,
                        actual_visit_date: previousMonthEnd
                    }
                );

                assert.equal(updated.status, 200);
                assert.equal(updated.body.success, true);

                // 全登録者数は同じ・当月だけ1人減る
                await assertSummary(5, 2);

                // 見学日を当月へ戻す
                const restored = await request(
                    "PUT",
                    `/visitors/${visitorId}`,
                    {
                        ...visitorData,
                        actual_visit_date: today
                    }
                );

                assert.equal(restored.status, 200);
                assert.equal(restored.body.success, true);

                await assertSummary(5, 3);

                // 当月の見学者を削除する
                const deleted = await request(
                    "DELETE",
                    `/visitors/${visitorId}`
                );

                assert.equal(deleted.status, 200);
                assert.equal(deleted.body.success, true);

                await assertSummary(4, 2);
            }
        );

        // A-06：DB保全・レスポンス形式
        await test(
            "A-06 DB保全・レスポンス形式",
            async () => {
                // 全5テーブルに保全確認用データを用意する
                db.prepare(`
                    INSERT INTO visitor_certificates (
                        visitor_id,
                        certificate_type
                    )
                    VALUES (?, ?)
                `).run(
                    targetVisitorId,
                    "身体障害者手帳"
                );

                const survey = await request(
                    "POST",
                    `/visitors/${targetVisitorId}/survey`,
                    {
                        response_date: monthStart,
                        employment_types: ["正社員"],
                        comments: "集計API保全確認用"
                    }
                );

                assert.equal(survey.status, 201);
                assert.equal(survey.body.success, true);

                const history = await request(
                    "POST",
                    `/visitors/${targetVisitorId}/followup-histories`,
                    {
                        contact_date: monthStart,
                        contact_method: "電話",
                        content: "集計API保全確認用"
                    }
                );

                assert.equal(history.status, 201);
                assert.equal(history.body.success, true);

                const before = getDatabaseSnapshot();

                // 全テーブルにデータが存在すること
                for (const rows of Object.values(before)) {
                    assert.ok(rows.length > 0);
                }

                // 関連レコード数に影響されず見学者だけを集計
                await assertSummary(4, 2);

                await assertRejectedQuery(
                    "unknown_field=1",
                    "unknown_field"
                );

                assert.deepEqual(
                    getDatabaseSnapshot(),
                    before
                );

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
                ).get();

                assert.equal(
                    integrity.integrity_check,
                    "ok"
                );

                assert.equal(db.isTransaction, false);

                console.log(
                    "DB整合性：ok・外部キー違反0件"
                );
            }
        );

        assert.equal(passed, 6);

        console.log(`機能テスト成功: ${passed}/6`);
        console.log("簡易集計APIの全機能テストに成功しました。");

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
