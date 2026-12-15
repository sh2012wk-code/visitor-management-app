/**
 * RepositoryとServiceの依存性注入および連携を検証する。
 * 開発用DBには接続せず、テストダブルを使用する。
 */

const assert = require("node:assert/strict");

const {
    createVisitorRepository
} = require("../src/repositories/visitorRepository");

const {
    createVisitorService,
    ValidationError
} = require("../src/services/visitorService");

// DBの動作を模したテスト用オブジェクトを生成する
function createFakeDatabase(name, insertId) {
    const calls = [];

    return {
        calls,

        prepare(sql) {
            calls.push({ method: "prepare", sql });

            return {
                all() {
                    calls.push({ method: "all" });

                    return [
                        {
                            id: 1,
                            name: name,
                            actual_visit_date: "2026-12-01",
                            staff_name: "テスト担当者"
                        }
                    ];
                },

                run(...params) {
                    calls.push({
                        method: "run",
                        params
                    });

                    return {
                        lastInsertRowid: insertId
                    };
                }
            };
        }
    };
}

// それぞれ独立した依存関係を組み立てる
const dbA = createFakeDatabase("テストA", 101);
const dbB = createFakeDatabase("テストB", 202);

const repositoryA = createVisitorRepository(dbA);
const repositoryB = createVisitorRepository(dbB);

const serviceA = createVisitorService(repositoryA);
const serviceB = createVisitorService(repositoryB);

// テスト①：一覧取得処理の連携
const visitorsA = serviceA.getAllVisitors();
const visitorsB = serviceB.getAllVisitors();

assert.equal(visitorsA[0].name, "テストA");
assert.equal(visitorsB[0].name, "テストB");

assert.equal(visitorsA[0].visitDate, "2026-12-01");
assert.equal(visitorsA[0].staff, "テスト担当者");

assert.equal(dbA.calls[1].method, "all");
assert.equal(dbB.calls[1].method, "all");

console.log("OK: 一覧取得処理の連携");

// テスト②：登録処理の連携
const validData = {
    name: "  テスト太郎  ",
    scheduledDate: "2026-12-01",
    actualVisitDate: "2026-12-01",
    staffName: "テスト担当者",
    visitStatus: "見学済",
    followupStatus: "未対応"
};

const idA = serviceA.createVisitor(validData);
const idB = serviceB.createVisitor(validData);

assert.equal(idA, 101);
assert.equal(idB, 202);

const runA = dbA.calls.find(
    (call) => call.method === "run"
);

const runB = dbB.calls.find(
    (call) => call.method === "run"
);

assert.equal(runA.params[0], "テスト太郎");
assert.equal(runB.params[0], "テスト太郎");

console.log("OK: 登録処理の連携");

// テスト③：入力エラー時にDBを操作しない
const beforeA = dbA.calls.length;
const beforeB = dbB.calls.length;

assert.throws(
    () => serviceA.createVisitor({
        ...validData,
        name: ""
    }),
    ValidationError
);

assert.equal(dbA.calls.length, beforeA);
assert.equal(dbB.calls.length, beforeB);

console.log("OK: 入力エラー時のDB操作防止");

// テスト④：開発用DBを読み込んでいない
const databasePath = require.resolve(
    "../src/database/database"
);

assert.equal(
    require.cache[databasePath],
    undefined
);

console.log("OK: 開発用DBモジュールの未読み込み");

console.log("------------------------------");
console.log("全4項目の検証に成功しました。");
console.log("------------------------------");
