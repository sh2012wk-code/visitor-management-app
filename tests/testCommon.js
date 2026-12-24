const assert = require("node:assert/strict");

const {
    AppError,
    ValidationError
} = require("../src/utils/errors");

const {
    validateObject,
    validateText,
    validateDate,
    validateMonth,
    validateChoice,
    validateEmail,
    validateId,
    validateArray,
    validateUnique,
    validateBoolean
} = require("../src/utils/validation");

const {
    getTodayJst,
    getCurrentMonthJst,
    getNowUtc
} = require("../src/utils/date");

const {
    withTransaction
} = require("../src/database/transaction");

const {
    createTestDatabase
} = require("./helpers/createTestDatabase");

const { createApp } = require("../app");

const {
    createVisitorRepository
} = require("../src/repositories/visitorRepository");

const {
    createVisitorService
} = require("../src/services/visitorService");

const {
    sendSuccess
} = require("../src/utils/response");

const {
    errorHandler
} = require("../src/middlewares/errorHandler");

// 1. 共通エラー
assert.equal(
    new AppError("NOT_FOUND", "テスト").status,
    404
);

assert.equal(
    new AppError("DUPLICATE_VISITOR", "テスト").status,
    409
);

console.log("OK: 共通エラー");

// 2. 入力検証
assert.equal(validateText("  太郎  ", "name"), "太郎");
assert.equal(validateText("   ", "name"), null);
assert.equal(validateText(undefined, "name"), null);

assert.equal(
    validateText("😀", "name", { maxLength: 1 }),
    "😀"
);

const invalidCases = [
    () => validateText("", "name", { required: true }),
    () => validateText(123, "name"),
    () => validateText("abc", "name", { maxLength: 2 }),
    () => validateText("a\0b", "name"),
    () => validateObject(null, []),
    () => validateObject([], []),
    () => validateObject({ unknown: 1 }, ["name"]),
    () => validateObject({}, ["name"], ["name"]),
    () => validateChoice("不明", "medication", ["有り", "無し"]),
    () => validateEmail("invalid-email"),
    () => validateId("0"),
    () => validateId("1.5"),
    () => validateId("9007199254740992"),
    () => validateArray({}, "certificates", 3),
    () => validateArray([1, 2, 3, 4], "certificates", 3),
    () => validateUnique(["有り", "有り"], "choices"),
    () => validateBoolean("true", "confirm_duplicate")
];

for (const run of invalidCases) {
    assert.throws(run, ValidationError);
}

assert.equal(validateId("123"), 123);
assert.equal(validateBoolean(false, "confirm_duplicate"), false);

assert.deepEqual(
    validateArray([], "certificates", 3),
    []
);

console.log("OK: 入力検証");

// 3. 日付・時刻
const now = new Date("2026-12-31T15:00:00.000Z");

assert.equal(getTodayJst(now), "2027-01-01");
assert.equal(getCurrentMonthJst(now), "2027-01");
assert.equal(getNowUtc(now), "2026-12-31T15:00:00.000Z");

assert.equal(
    validateDate("2028-02-29", "date"),
    "2028-02-29"
);

assert.throws(
    () => validateDate("2026-02-29", "date"),
    ValidationError
);

assert.throws(
    () => validateDate("0000-01-01", "date"),
    ValidationError
);

assert.throws(
    () => validateDate("2026-12-16", "date", {
        max: "2026-12-15"
    }),
    ValidationError
);

assert.equal(
    validateMonth("2026-12", "month"),
    "2026-12"
);

assert.throws(
    () => validateMonth("2026-13", "month"),
    ValidationError
);

console.log("OK: 日付・時刻");

// 4. トランザクションとアプリ生成
const db = createTestDatabase();

try {
    db.exec(`
        CREATE TABLE transaction_test (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL
        )
    `);

    const insert = db.prepare(
        "INSERT INTO transaction_test (name) VALUES (?)"
    );

    const count = () => db.prepare(
        "SELECT COUNT(*) AS count FROM transaction_test"
    ).get().count;

    const result = withTransaction(db, () => {
        insert.run("テストA");
        return 100;
    });

    assert.equal(result, 100);
    assert.equal(count(), 1);

    assert.throws(() => {
        withTransaction(db, () => {
            insert.run("テストB");
            throw new Error("テスト用エラー");
        });
    }, /テスト用エラー/);

    assert.equal(count(), 1);

    assert.throws(() => {
        withTransaction(db, () => {
            withTransaction(db, () => {});
        });
    }, /二重開始/);

    assert.equal(db.isTransaction, false);

    console.log("OK: COMMIT・ROLLBACK・二重開始防止");

    const app = createApp(db);

    assert.equal(typeof app, "function");

    assert.equal(
        require.cache[
            require.resolve("../src/database/database")
        ],
        undefined
    );

    // 独立した2つのDB・Repository・Serviceを検証する
    const dbB = createTestDatabase();

    try {
        const appB = createApp(dbB);

        assert.equal(typeof appB, "function");
        assert.notEqual(app, appB);

        const repositoryA = createVisitorRepository(db);
        const repositoryB = createVisitorRepository(dbB);

        const serviceA = createVisitorService(repositoryA, db);
        const serviceB = createVisitorService(repositoryB, dbB);

        const validData = {
            name: "  依存性注入テストA  ",
            actual_visit_date: getTodayJst(),
            staff_name: "テスト担当者",
            certificates: []
        };

        // 両方のDBが独立した初期状態であること
        assert.equal(serviceA.getAllVisitors({}).count, 0);
        assert.equal(serviceB.getAllVisitors({}).count, 0);

        // DB Aに登録してもDB Bには影響しない
        const idA = serviceA.createVisitor(validData);

        assert.equal(serviceA.getAllVisitors({}).count, 1);
        assert.equal(serviceB.getAllVisitors({}).count, 0);

        // DB Bに別の見学者を登録する
        const idB = serviceB.createVisitor({
            ...validData,
            name: "依存性注入テストB"
        });

        assert.equal(serviceA.getAllVisitors({}).count, 1);
        assert.equal(serviceB.getAllVisitors({}).count, 1);

        // それぞれのDBから正しい情報を取得する
        assert.equal(
            serviceA.getVisitorDetail(String(idA)).visitor.name,
            "依存性注入テストA"
        );

        assert.equal(
            serviceB.getVisitorDetail(String(idB)).visitor.name,
            "依存性注入テストB"
        );

        assert.equal(db.isTransaction, false);
        assert.equal(dbB.isTransaction, false);

    } finally {
        dbB.close();
    }

    // 不正入力時にRepository・DBへアクセスしないことを検証する
    const noDatabaseAccess = new Proxy({}, {
        get(target, property) {
            throw new Error(
                `予期しないDBアクセス: ${String(property)}`
            );
        }
    });

    const isolatedService = createVisitorService(
        noDatabaseAccess,
        noDatabaseAccess
    );

    assert.throws(
        () => isolatedService.createVisitor({
            name: "",
            actual_visit_date: getTodayJst(),
            staff_name: "テスト担当者",
            certificates: []
        }),
        ValidationError
    );

    // 追加検証後も開発用DBが読み込まれていないこと
    assert.equal(
        require.cache[
            require.resolve("../src/database/database")
        ],
        undefined
    );

    console.log("OK: アプリ生成・開発用DB分離");

} finally {
    db.close();
}

// 5. レスポンス処理
function createFakeResponse() {
    return {
        statusCode: null,
        body: null,
        headersSent: false,

        status(code) {
            this.statusCode = code;
            return this;
        },

        json(body) {
            this.body = body;
            return this;
        }
    };
}

const successRes = createFakeResponse();

sendSuccess(successRes, { id: 1 }, 201);

assert.equal(successRes.statusCode, 201);
assert.deepEqual(successRes.body, {
    success: true,
    data: { id: 1 }
});

const errorRes = createFakeResponse();

errorHandler(
    new ValidationError({
        name: "氏名を入力してください。"
    }),
    {},
    errorRes,
    () => {}
);

assert.equal(errorRes.statusCode, 400);
assert.deepEqual(errorRes.body, {
    success: false,
    error: {
        code: "VALIDATION_ERROR",
        message: "入力内容を確認してください。",
        field_errors: {
            name: "氏名を入力してください。"
        }
    }
});

const jsonErrorRes = createFakeResponse();

errorHandler(
    { type: "entity.parse.failed" },
    {},
    jsonErrorRes,
    () => {}
);

assert.equal(jsonErrorRes.statusCode, 400);
assert.equal(
    jsonErrorRes.body.error.code,
    "INVALID_JSON"
);

console.log("OK: 共通レスポンス・エラー処理");

console.log("共通基盤の全検証に成功しました。");
