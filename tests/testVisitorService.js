/**
 * 見学者新規登録処理のテスト
 *
 * 【テスト対象】
 * visitorService.js / createVisitor()
 *
 * 【テスト内容】
 * 正常系：データ登録・入力値の正規化
 * 異常系：バリデーション・不正データの登録拒否
 *
 * 【注意事項】
 * ROLLBACKによりテスト時のDB変更を取り消す。
 *
 * 【実行方法】
 * node tests/testVisitorService.js
 */

const db = require("../src/database/database");
const visitorService = require("../src/services/visitorService");
const assert = require("node:assert/strict");

const validData = {
    name: "  テスト太郎  ",
    nameKana: "テストタロウ",
    phone: "",
    email: "",
    scheduledDate: "2026-12-01",
    actualVisitDate: "2026-12-01",
    staffName: "佐藤",
    visitStatus: "見学済",
    followupStatus: "未対応",
    nextFollowupDate: "",
    remarks: "Service層の動作確認"
};

function getVisitorCount() { //登録件数を取得 / 戻り値:number
    return db.prepare(
        "SELECT COUNT(*) AS count FROM visitors"
    ).get().count;
}

db.exec("BEGIN");

try {
    // 正常系テスト
    const beforeCount = getVisitorCount();

    const id = visitorService.createVisitor(validData);

    const row = db.prepare(
        "SELECT * FROM visitors WHERE id = ?"
    ).get(id);

    assert.equal(getVisitorCount(), beforeCount + 1);
    assert.equal(row.name, "テスト太郎"); //一致確認
    assert.equal(row.phone, null);
    assert.equal(row.email, null);
    assert.equal(row.next_followup_date, null);

    console.log("正常系：見学者登録 成功");
    console.log("正常系：空白の除去 成功");
    console.log("正常系：nullへの変換 成功");

    // 見学予定の場合の日付チェック
    const scheduledId = visitorService.createVisitor({
        ...validData, //正常なテストデータ
        visitStatus: "見学予定",
        actualVisitDate: ""
    });

    const scheduledRow = db.prepare(
        "SELECT * FROM visitors WHERE id = ?"
    ).get(scheduledId);

    assert.equal(scheduledRow.actual_visit_date, null);

    console.log("正常系：見学予定・実際の見学日なし 成功");

    // 異常系テスト
    const invalidCases = [
        ["氏名が空白のみ", { name: "   " }],
        ["氏名が51文字", { name: "あ".repeat(51) }],
        ["氏名が数値型", { name: 123 }],
        ["不正なメールアドレス", { email: "test" }],
        ["存在しない日付", { scheduledDate: "2026-02-30" }],
        ["不正な見学ステータス", { visitStatus: "不明" }],
        ["不正な追客ステータス", { followupStatus: "不明" }],
        ["見学済・実際の見学日なし", { actualVisitDate: "" }]
    ];

// invalidCasesからテスト名と不正な入力データを1件ずつ取得
// label：配列の1番目の要素（テスト名）
// changes：配列の2番目の要素（変更する項目と値）
    for (const [label, changes] of invalidCases) {

        // テスト実行前のDBの登録件数を取得
        const count = getVisitorCount();

        // ValidationErrorが発生することを確認
        assert.throws(() => {
            // テスト対象の項目だけを不正な値に上書きして渡す
            visitorService.createVisitor({
                ...validData, // 正常なテストデータを展開
                ...changes // テスト対象の項目を上書き
            });
        // 発生した例外がこのクラスのインスタンスか確認する
        }, visitorService.ValidationError);

        // 不正なデータが登録されていないことを確認
        // テスト実行前と実行後の登録件数を比較する
        assert.equal(getVisitorCount(), count);
        // すべてのチェックを通過した場合に成功と表示
        console.log(`異常系：${label} 成功`);
    }

    console.log("すべてのテストに成功しました。");

} finally {
    db.exec("ROLLBACK"); //変更内容の取り消し
    db.close();
}