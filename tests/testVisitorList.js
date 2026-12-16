const assert = require("node:assert/strict");
const { createTestDatabase } = require("./helpers/createTestDatabase");
const { createApp } = require("../app");

// 一覧・検索テスト用の架空データを登録する
function insertTestData(db) {
    const statement = db.prepare(`
        INSERT INTO visitors (
            name,
            name_kana,
            actual_visit_date,
            staff_name
        )
        VALUES (?, ?, ?, ?)
    `);

    statement.run("山田太郎", "ヤマダタロウ", "2026-12-01", "佐藤");
    statement.run("鈴木花子", "スズキハナコ", "2026-12-03", "山田");
    statement.run("山田次郎", "ヤマダジロウ", "2026-12-03", "田中");
    statement.run("テスト%_\\", null, "2026-12-02", "佐藤");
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

        // 一覧・検索APIへの共通リクエスト処理
        async function request(query = "") {
            const response = await fetch(
                `${baseUrl}/api/visitors${query}`
            );

            return {
                status: response.status,
                body: await response.json()
            };
        }

        // 全件取得の基本動作を確認する
        const result = await request();

        assert.equal(result.status, 200);
        assert.equal(result.body.success, true);
        assert.equal(result.body.data.count, 4);

        console.log("OK: 一覧取得の基本動作");

        // 正常レスポンス・取得ID・件数を共通検証する
        async function assertSearch(query, expectedIds, label) {
            const result = await request(query);

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);

            const { items, count } = result.body.data;

            assert.equal(count, expectedIds.length);
            assert.deepEqual(
                items.map(item => item.id),
                expectedIds
            );

            console.log(`OK: ${label}`);
        }

        // 全件取得・並び順
        await assertSearch("", [3, 2, 4, 1], "全件取得・並び順");

        // キーワードによる部分一致検索
        await assertSearch("?keyword=太郎", [1], "氏名検索");
        await assertSearch("?keyword=ヤマダ", [3, 1], "フリガナ検索");
        await assertSearch("?keyword=佐藤", [4, 1], "担当者検索");
        await assertSearch("?keyword=山田", [3, 2, 1], "OR検索");

        // 見学日の完全一致検索
        await assertSearch(
            "?visit_date=2026-12-03",
            [3, 2],
            "見学日検索"
        );

        // キーワードと見学日のAND検索
        await assertSearch(
            "?keyword=山田&visit_date=2026-12-03",
            [3, 2],
            "AND検索"
        );

        // 該当データが存在しない場合
        await assertSearch("?keyword=該当なし", [], "検索結果0件");

        // 一覧APIが返す項目を検証する
        const expectedKeys = [
            "id",
            "name",
            "name_kana",
            "actual_visit_date",
            "staff_name",
            "next_followup_date"
        ].sort();

        for (const item of result.body.data.items) {
            assert.deepEqual(Object.keys(item).sort(), expectedKeys);
            assert.equal(item.next_followup_date, null);
        }

        console.log("OK: 取得項目・NULL値");

        // LIKEの特殊文字を通常の文字として検索する
        await assertSearch("?keyword=%25", [4], "パーセント検索");
        await assertSearch("?keyword=_", [4], "アンダースコア検索");
        await assertSearch("?keyword=%5C", [4], "バックスラッシュ検索");

        // 空白・空文字は検索条件なしとして扱う
        await assertSearch("?keyword=", [3, 2, 4, 1], "空文字検索");
        await assertSearch(
            "?keyword=%20%20&visit_date=%20",
            [3, 2, 4, 1],
            "空白検索"
        );

        // 不正な検索条件に対するエラーレスポンスを検証する
        async function assertInvalid(query, field, label) {
            const result = await request(query);

            assert.equal(result.status, 400);
            assert.equal(result.body.success, false);
            assert.equal(result.body.error.code, "VALIDATION_ERROR");

            assert.equal(
                typeof result.body.error.field_errors[field],
                "string"
            );

            console.log(`OK: ${label}`);
        }

        await assertInvalid(
            `?keyword=${"あ".repeat(101)}`,
            "keyword",
            "キーワード文字数超過"
        );

        await assertInvalid(
            "?visit_date=2026/12/03",
            "visit_date",
            "日付形式不正"
        );

        await assertInvalid(
            "?visit_date=2026-02-30",
            "visit_date",
            "存在しない日付"
        );

        await assertInvalid(
            "?keyword=山田&keyword=佐藤",
            "keyword",
            "検索条件の重複指定"
        );

        await assertInvalid(
            "?address=大阪",
            "address",
            "未定義の検索項目"
        );

        console.log("一覧・検索APIの全テストに成功しました。");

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