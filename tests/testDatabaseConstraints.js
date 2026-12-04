/**
 * DBのテーブル制約および外部キー制約を検証する。
 * インメモリDBを使用し、既存データへの影響を防止する。
 */

const { DatabaseSync } = require("node:sqlite");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const schemaPath = path.join(
    __dirname,
    "../src/database/schema.sql"
);

const schema = fs.readFileSync(schemaPath, "utf8");

// テストごとに独立したDBを作成する
const createTestDatabase = () => {
    const db = new DatabaseSync(":memory:");

    try {
        db.exec("PRAGMA foreign_keys = ON");
        db.exec(schema);

        return db;
    } catch (error) {
        db.close();
        throw error;
    }
};

let passedTests = 0;

// テストの実行とDB接続の解放を共通化する
const runTest = (testName, testFunction) => {
    const db = createTestDatabase();

    try {
        testFunction(db);
        passedTests++;
        console.log(`OK: ${testName}`);
    } finally {
        db.close();
    }
};

// テスト環境の動作確認
runTest("テストDBの初期化", (db) => {
    const { foreign_keys } = db.prepare(
        "PRAGMA foreign_keys"
    ).get();

    assert.equal(foreign_keys, 1);

    const { count } = db.prepare(`
        SELECT COUNT(*) AS count
        FROM sqlite_schema
        WHERE type = 'table'
          AND name NOT GLOB 'sqlite_*'
    `).get();

    assert.equal(count, 5);
});

// visitorsのテスト用データ
const validVisitor = {
    $name: "テスト太郎",
    $name_kana: null,
    $gender: null,
    $birth_date: null,
    $address: null,
    $phone: null,
    $email: null,
    $disability_name: null,
    $medication: null,
    $seizure: null,
    $disability_history: null,
    $actual_visit_date: "2026-12-01",
    $staff_name: "テスト担当者",
    $next_followup_date: null,
    $remarks: null
};

// 正常なデータを基準に、検証対象の項目だけ変更する
const insertVisitor = (db, overrides = {}) => {
    return db.prepare(`
        INSERT INTO visitors (
            name,
            name_kana,
            gender,
            birth_date,
            address,
            phone,
            email,
            disability_name,
            medication,
            seizure,
            disability_history,
            actual_visit_date,
            staff_name,
            next_followup_date,
            remarks
        ) VALUES (
            $name,
            $name_kana,
            $gender,
            $birth_date,
            $address,
            $phone,
            $email,
            $disability_name,
            $medication,
            $seizure,
            $disability_history,
            $actual_visit_date,
            $staff_name,
            $next_followup_date,
            $remarks
        )
    `).run({
        ...validVisitor,
        ...overrides
    });
};

// 正常系：必須項目のみで登録できる
runTest("visitors：必須項目のみで登録", (db) => {
    const result = insertVisitor(db);

    assert.equal(result.changes, 1);

    const visitor = db.prepare(`
        SELECT *
        FROM visitors
        WHERE id = ?
    `).get(result.lastInsertRowid);

    assert.equal(visitor.name, "テスト太郎");
    assert.equal(visitor.medication, null);
    assert.equal(visitor.seizure, null);
});

// 異常系：必須項目のNULLを拒否する
const requiredVisitorFields = [
    "$name",
    "$actual_visit_date",
    "$staff_name"
];

for (const field of requiredVisitorFields) {
    runTest(`visitors：${field}のNOT NULL制約`, (db) => {
        assert.throws(
            () => insertVisitor(db, {
                [field]: null
            }),
            /NOT NULL constraint failed/
        );
    });
}

// 文字数制限
const visitorLengthLimits = {
    $name: 50,
    $name_kana: 100,
    $gender: 30,
    $address: 300,
    $phone: 20,
    $email: 254,
    $disability_name: 200,
    $disability_history: 500,
    $staff_name: 50,
    $remarks: 500
};

for (const [field, maxLength] of Object.entries(visitorLengthLimits)) {
    runTest(`visitors：${field}の文字数上限`, (db) => {
        // 上限ちょうどの場合は登録可能
        assert.equal(
            insertVisitor(db, {
                [field]: "あ".repeat(maxLength)
            }).changes,
            1
        );

        // 上限を1文字超えた場合は登録不可
        assert.throws(
            () => insertVisitor(db, {
                [field]: "あ".repeat(maxLength + 1)
            }),
            /CHECK constraint failed/
        );
    });
}

// 必須文字列の空文字チェック
for (const field of ["$name", "$staff_name"]) {
    runTest(`visitors：${field}の空文字チェック`, (db) => {
        assert.throws(
            () => insertVisitor(db, {
                [field]: ""
            }),
            /CHECK constraint failed/
        );
    });
}

// 服薬・発作の定義外の選択値を拒否する
for (const field of ["$medication", "$seizure"]) {
    runTest(`visitors：${field}の選択値チェック`, (db) => {
        assert.throws(
            () => insertVisitor(db, {
                [field]: "不明"
            }),
            /CHECK constraint failed/
        );
    });
}

// 服薬・発作に応じた条件付き必須チェック
const disabilityCases = [
    ["無し", "無し", null, true],
    [null, null, null, true],
    ["有り", null, "服薬により症状は安定している。", true],
    [null, "有り", "定期的に発作が発生する。", true],
    ["有り", "有り", "通院を継続している。", true],
    ["有り", "無し", null, false],
    ["無し", "有り", null, false],
    ["有り", "有り", null, false],
    ["有り", null, null, false],
    [null, "有り", null, false],
    ["有り", "無し", "", false],
    ["有り", "無し", "   ", false],
    ["有り", "無し", "　", false],
    ["有り", "無し", "\t\n", false]
];

for (const [index, testCase] of disabilityCases.entries()) {
    const [medication, seizure, history, expected] = testCase;

    runTest(`visitors：条件付き必須 No.${index + 1}`, (db) => {
        const overrides = {
            $medication: medication,
            $seizure: seizure,
            $disability_history: history
        };

        if (expected) {
            assert.equal(
                insertVisitor(db, overrides).changes,
                1
            );
        } else {
            assert.throws(
                () => insertVisitor(db, overrides),
                /CHECK constraint failed/
            );
        }
    });
}

// surveysのテスト用データ
const validSurvey = {
    $response_date: "2026-12-01",
    $desired_income: null,
    $desired_occupation: null,
    $desired_work_location: null,
    $current_concerns: null,
    $referral_source: null,
    $comments: null
};

// 正常なデータを基準に、検証対象の項目だけ変更する
const insertSurvey = (db, visitorId, overrides = {}) => {
    return db.prepare(`
        INSERT INTO surveys (
            visitor_id,
            response_date,
            desired_income,
            desired_occupation,
            desired_work_location,
            current_concerns,
            referral_source,
            comments
        ) VALUES (
            $visitor_id,
            $response_date,
            $desired_income,
            $desired_occupation,
            $desired_work_location,
            $current_concerns,
            $referral_source,
            $comments
        )
    `).run({
        ...validSurvey,
        $visitor_id: visitorId,
        ...overrides
    });
};


// 正常系：必須項目のみで登録できる
runTest("surveys：必須項目のみで登録", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;
    const result = insertSurvey(db, visitorId);

    assert.equal(result.changes, 1);

    const survey = db.prepare(`
        SELECT *
        FROM surveys
        WHERE id = ?
    `).get(result.lastInsertRowid);

    assert.equal(survey.visitor_id, visitorId);
    assert.equal(survey.response_date, "2026-12-01");
    assert.equal(survey.desired_income, null);
    assert.equal(survey.referral_source, null);
});

// 異常系：必須項目のNULLを拒否する
const requiredSurveyFields = [
    "$visitor_id",
    "$response_date"
];

for (const field of requiredSurveyFields) {
    runTest(`surveys：${field}のNOT NULL制約`, (db) => {
        const visitorId = insertVisitor(db).lastInsertRowid;

        assert.throws(
            () => insertSurvey(db, visitorId, {
                [field]: null
            }),
            /NOT NULL constraint failed/
        );
    });
}

// 文字数制限
const surveyLengthLimits = {
    $desired_income: 100,
    $desired_occupation: 200,
    $desired_work_location: 200,
    $current_concerns: 500,
    $referral_source: 200,
    $comments: 1000
};

for (const [field, maxLength] of Object.entries(surveyLengthLimits)) {
    runTest(`surveys：${field}の文字数上限`, (db) => {
        const visitorAId = insertVisitor(db).lastInsertRowid;
        const visitorBId = insertVisitor(db).lastInsertRowid;

        // 上限ちょうどの場合は登録可能
        assert.equal(
            insertSurvey(db, visitorAId, {
                [field]: "あ".repeat(maxLength)
            }).changes,
            1
        );

        // 上限を1文字超えた場合は登録不可
        assert.throws(
            () => insertSurvey(db, visitorBId, {
                [field]: "あ".repeat(maxLength + 1)
            }),
            /CHECK constraint failed/
        );
    });
}


// アンケートの重複登録防止
runTest("surveys：visitor_idのUNIQUE制約", (db) => {
    const visitorAId = insertVisitor(db).lastInsertRowid;
    const visitorBId = insertVisitor(db).lastInsertRowid;

    // 1件目のアンケート登録
    assert.equal(
        insertSurvey(db, visitorAId).changes,
        1
    );

    // 同じ見学者への重複登録を拒否する
    assert.throws(
        () => insertSurvey(db, visitorAId),
        /UNIQUE constraint failed/
    );

    // 別の見学者であれば登録可能
    assert.equal(
        insertSurvey(db, visitorBId).changes,
        1
    );
});


// 認知経路を自由記述で登録できる
runTest("surveys：認知経路の自由記述", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    const referralSource =
        "インターネットで検索し、家族からも紹介された。";

    const result = insertSurvey(db, visitorId, {
        $referral_source: referralSource
    });

    assert.equal(result.changes, 1);

    const survey = db.prepare(`
        SELECT referral_source
        FROM surveys
        WHERE id = ?
    `).get(result.lastInsertRowid);

    assert.equal(survey.referral_source, referralSource);
});


// followup_historiesのテスト用データ
const validFollowupHistory = {
    $contact_date: null,
    $contact_method: null,
    $staff_name: null,
    $content: "テスト対応内容"
};

// 正常なデータを基準に、検証対象の項目だけ変更する
const insertFollowupHistory = (db, visitorId, overrides = {}) => {
    return db.prepare(`
        INSERT INTO followup_histories (
            visitor_id,
            contact_date,
            contact_method,
            staff_name,
            content
        ) VALUES (
            $visitor_id,
            $contact_date,
            $contact_method,
            $staff_name,
            $content
        )
    `).run({
        ...validFollowupHistory,
        $visitor_id: visitorId,
        ...overrides
    });
};


// 正常系：全項目を入力して登録できる
runTest("followup_histories：全項目入力", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    const result = insertFollowupHistory(db, visitorId, {
        $contact_date: "2026-12-02",
        $contact_method: "電話",
        $staff_name: "テスト担当者",
        $content: "見学後の状況を確認した。"
    });

    assert.equal(result.changes, 1);
});

// 正常系：いずれか1項目のみで登録できる
const singleFollowupFields = {
    $contact_date: "2026-12-02",
    $contact_method: "電話",
    $staff_name: "テスト担当者",
    $content: "見学後の状況を確認した。"
};

for (const [field, value] of Object.entries(singleFollowupFields)) {
    runTest(`followup_histories：${field}のみ入力`, (db) => {
        const visitorId = insertVisitor(db).lastInsertRowid;

        assert.equal(
            insertFollowupHistory(db, visitorId, {
                $content: null,
                [field]: value
            }).changes,
            1
        );
    });
}

// 異常系：見学者IDのNULLを拒否する
runTest("followup_histories：visitor_idのNOT NULL制約", (db) => {
    assert.throws(
        () => insertFollowupHistory(db, null),
        /NOT NULL constraint failed/
    );
});


// 文字数制限
const followupLengthLimits = {
    $staff_name: 50,
    $content: 1000
};

for (const [field, maxLength] of Object.entries(followupLengthLimits)) {
    runTest(`followup_histories：${field}の文字数上限`, (db) => {
        const visitorId = insertVisitor(db).lastInsertRowid;

        assert.equal(
            insertFollowupHistory(db, visitorId, {
                [field]: "あ".repeat(maxLength)
            }).changes,
            1
        );

        assert.throws(
            () => insertFollowupHistory(db, visitorId, {
                [field]: "あ".repeat(maxLength + 1)
            }),
            /CHECK constraint failed/
        );
    });
}

// 対応方法の正常な選択値
runTest("followup_histories：対応方法の正常値", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    const methods = ["電話", "メール", "対面", "その他"];

    for (const method of methods) {
        assert.equal(
            insertFollowupHistory(db, visitorId, {
                $contact_method: method
            }).changes,
            1
        );
    }
});

// 対応方法の定義外の選択値
runTest("followup_histories：対応方法の異常値", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    assert.throws(
        () => insertFollowupHistory(db, visitorId, {
            $contact_method: "不明"
        }),
        /CHECK constraint failed/
    );
});


// 全項目が未入力または空白のみの場合は登録不可
const emptyFollowupCases = [
    ["NULL", null],
    ["空文字", ""],
    ["半角スペース", "   "],
    ["全角スペース", "　"],
    ["タブ・改行", "\t\n"]
];

for (const [label, value] of emptyFollowupCases) {
    runTest(`followup_histories：全項目未入力（${label}）`, (db) => {
        const visitorId = insertVisitor(db).lastInsertRowid;

        assert.throws(
            () => insertFollowupHistory(db, visitorId, {
                $contact_date: value,
                $contact_method: null,
                $staff_name: value,
                $content: value
            }),
            /CHECK constraint failed/
        );
    });
}


// visitor_certificatesのテスト用データ
const validCertificate = {
    $certificate_type: "身体障害者手帳",
    $certificate_grade: null,
    $certificate_acquired_month: null
};

// 正常なデータを基準に、検証対象の項目だけ変更する
const insertCertificate = (db, visitorId, overrides = {}) => {
    return db.prepare(`
        INSERT INTO visitor_certificates (
            visitor_id,
            certificate_type,
            certificate_grade,
            certificate_acquired_month
        ) VALUES (
            $visitor_id,
            $certificate_type,
            $certificate_grade,
            $certificate_acquired_month
        )
    `).run({
        ...validCertificate,
        $visitor_id: visitorId,
        ...overrides
    });
};

// 正常系：全項目を入力して登録できる
runTest("visitor_certificates：全項目入力", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    const result = insertCertificate(db, visitorId, {
        $certificate_grade: "2級",
        $certificate_acquired_month: "2020-04"
    });

    assert.equal(result.changes, 1);

    const certificate = db.prepare(`
        SELECT *
        FROM visitor_certificates
        WHERE id = ?
    `).get(result.lastInsertRowid);

    assert.equal(certificate.visitor_id, visitorId);
    assert.equal(certificate.certificate_type, "身体障害者手帳");
    assert.equal(certificate.certificate_grade, "2級");
    assert.equal(certificate.certificate_acquired_month, "2020-04");
});

// 正常系：必須項目のみで登録できる
runTest("visitor_certificates：必須項目のみで登録", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;
    const result = insertCertificate(db, visitorId);

    assert.equal(result.changes, 1);

    const certificate = db.prepare(`
        SELECT *
        FROM visitor_certificates
        WHERE id = ?
    `).get(result.lastInsertRowid);

    assert.equal(certificate.certificate_grade, null);
    assert.equal(certificate.certificate_acquired_month, null);
});

// 異常系：必須項目のNULLを拒否する
const requiredCertificateFields = [
    "$visitor_id",
    "$certificate_type"
];

for (const field of requiredCertificateFields) {
    runTest(`visitor_certificates：${field}のNOT NULL制約`, (db) => {
        const visitorId = insertVisitor(db).lastInsertRowid;

        assert.throws(
            () => insertCertificate(db, visitorId, {
                [field]: null
            }),
            /NOT NULL constraint failed/
        );
    });
}

// 等級の文字数制限
runTest("visitor_certificates：等級の文字数上限", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    // 上限ちょうどの場合は登録可能
    assert.equal(
        insertCertificate(db, visitorId, {
            $certificate_grade: "あ".repeat(20)
        }).changes,
        1
    );

    // 上限を1文字超えた場合は登録不可
    assert.throws(
        () => insertCertificate(db, visitorId, {
            $certificate_type: "療育手帳",
            $certificate_grade: "あ".repeat(21)
        }),
        /CHECK constraint failed/
    );
});

// 定義外の手帳区分を拒否する
runTest("visitor_certificates：手帳区分の異常値", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;

    assert.throws(
        () => insertCertificate(db, visitorId, {
            $certificate_type: "その他"
        }),
        /CHECK constraint failed/
    );
});


// 手帳区分の複数登録・重複登録防止
runTest("visitor_certificates：複合UNIQUE制約", (db) => {
    const visitorAId = insertVisitor(db).lastInsertRowid;
    const visitorBId = insertVisitor(db).lastInsertRowid;

    const certificateTypes = [
        "身体障害者手帳",
        "療育手帳",
        "精神障害者保健福祉手帳"
    ];

    // 同じ見学者に異なる3種類の手帳を登録できる
    for (const type of certificateTypes) {
        assert.equal(
            insertCertificate(db, visitorAId, {
                $certificate_type: type
            }).changes,
            1
        );
    }

    // 同じ見学者への同一区分の重複登録を拒否する
    for (const type of certificateTypes) {
        assert.throws(
            () => insertCertificate(db, visitorAId, {
                $certificate_type: type
            }),
            /UNIQUE constraint failed/
        );
    }

    // 別の見学者であれば同じ手帳区分でも登録可能
    assert.equal(
        insertCertificate(db, visitorBId).changes,
        1
    );

    // 見学者Aの登録件数を確認する
    const { count } = db.prepare(`
        SELECT COUNT(*) AS count
        FROM visitor_certificates
        WHERE visitor_id = ?
    `).get(visitorAId);

    assert.equal(count, 3);
});

// survey_employment_typesのテスト用データ
const validEmploymentType = {
    $employment_type: "正社員"
};

// 正常なデータを基準に、検証対象の項目だけ変更する
const insertEmploymentType = (db, surveyId, overrides = {}) => {
    return db.prepare(`
        INSERT INTO survey_employment_types (
            survey_id,
            employment_type
        ) VALUES (
            $survey_id,
            $employment_type
        )
    `).run({
        ...validEmploymentType,
        $survey_id: surveyId,
        ...overrides
    });
};

// 正常系：希望雇用形態を登録できる
runTest("survey_employment_types：正常登録", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;
    const surveyId = insertSurvey(db, visitorId).lastInsertRowid;

    const result = insertEmploymentType(db, surveyId);

    assert.equal(result.changes, 1);

    const employmentType = db.prepare(`
        SELECT *
        FROM survey_employment_types
        WHERE id = ?
    `).get(result.lastInsertRowid);

    assert.equal(employmentType.survey_id, surveyId);
    assert.equal(employmentType.employment_type, "正社員");
});

// 異常系：必須項目のNULLを拒否する
const requiredEmploymentFields = [
    "$survey_id",
    "$employment_type"
];

for (const field of requiredEmploymentFields) {
    runTest(`survey_employment_types：${field}のNOT NULL制約`, (db) => {
        const visitorId = insertVisitor(db).lastInsertRowid;
        const surveyId = insertSurvey(db, visitorId).lastInsertRowid;

        assert.throws(
            () => insertEmploymentType(db, surveyId, {
                [field]: null
            }),
            /NOT NULL constraint failed/
        );
    });
}

// 定義外の雇用形態を拒否する
runTest("survey_employment_types：雇用形態の異常値", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;
    const surveyId = insertSurvey(db, visitorId).lastInsertRowid;

    assert.throws(
        () => insertEmploymentType(db, surveyId, {
            $employment_type: "その他"
        }),
        /CHECK constraint failed/
    );
});

// 雇用形態の複数登録・重複登録防止
runTest("survey_employment_types：複合UNIQUE制約", (db) => {
    const visitorAId = insertVisitor(db).lastInsertRowid;
    const visitorBId = insertVisitor(db).lastInsertRowid;

    const surveyAId = insertSurvey(db, visitorAId).lastInsertRowid;
    const surveyBId = insertSurvey(db, visitorBId).lastInsertRowid;

    const employmentTypes = [
        "正社員",
        "契約社員",
        "派遣社員",
        "パート/アルバイト"
    ];

    // 同じアンケートに異なる4種類の雇用形態を登録できる
    for (const type of employmentTypes) {
        assert.equal(
            insertEmploymentType(db, surveyAId, {
                $employment_type: type
            }).changes,
            1
        );
    }

    // 同じアンケートへの同一雇用形態の重複登録を拒否する
    for (const type of employmentTypes) {
        assert.throws(
            () => insertEmploymentType(db, surveyAId, {
                $employment_type: type
            }),
            /UNIQUE constraint failed/
        );
    }

    // 別のアンケートであれば同じ雇用形態でも登録可能
    assert.equal(
        insertEmploymentType(db, surveyBId).changes,
        1
    );

    // アンケートAの登録件数を確認する
    const { count } = db.prepare(`
        SELECT COUNT(*) AS count
        FROM survey_employment_types
        WHERE survey_id = ?
    `).get(surveyAId);

    assert.equal(count, 4);
});


// 存在しない親IDへの参照を拒否する
const foreignKeyCases = [
    ["surveys", insertSurvey],
    ["followup_histories", insertFollowupHistory],
    ["visitor_certificates", insertCertificate],
    ["survey_employment_types", insertEmploymentType]
];

for (const [table, insertFunction] of foreignKeyCases) {
    runTest(`${table}：外部キー制約`, (db) => {
        assert.throws(
            () => insertFunction(db, 999),
            /FOREIGN KEY constraint failed/
        );
    });
}


// 見学者削除時の連鎖削除
runTest("visitors：関連情報の連鎖削除", (db) => {
    const visitorAId = insertVisitor(db).lastInsertRowid;
    const visitorBId = insertVisitor(db).lastInsertRowid;

    const surveyAId = insertSurvey(db, visitorAId).lastInsertRowid;
    const surveyBId = insertSurvey(db, visitorBId).lastInsertRowid;

    // 両方の見学者に関連情報を登録する
    insertCertificate(db, visitorAId);
    insertCertificate(db, visitorBId);

    insertFollowupHistory(db, visitorAId);
    insertFollowupHistory(db, visitorBId);

    insertEmploymentType(db, surveyAId);
    insertEmploymentType(db, surveyBId);

    // 見学者Aのみ削除する
    const result = db.prepare(`
        DELETE FROM visitors
        WHERE id = ?
    `).run(visitorAId);

    assert.equal(result.changes, 1);

    // 削除対象のIDと、残すべきIDを管理する
    const cascadeTargets = [
        ["visitors", "id", visitorAId, visitorBId],
        ["surveys", "visitor_id", visitorAId, visitorBId],
        ["visitor_certificates", "visitor_id", visitorAId, visitorBId],
        ["followup_histories", "visitor_id", visitorAId, visitorBId],
        ["survey_employment_types", "survey_id", surveyAId, surveyBId]
    ];

    for (const [table, column, deletedId, remainingId] of cascadeTargets) {
        const countStatement = db.prepare(`
            SELECT COUNT(*) AS count
            FROM ${table}
            WHERE ${column} = ?
        `);

        // 見学者Aに関連するデータが削除されている
        assert.equal(
            countStatement.get(deletedId).count,
            0
        );

        // 見学者Bに関連するデータが残っている
        assert.equal(
            countStatement.get(remainingId).count,
            1
        );
    }

    // 外部キー制約違反が発生していないことを確認する
    assert.equal(
        db.prepare("PRAGMA foreign_key_check").all().length,
        0
    );
});

// アンケート削除時の連鎖削除
runTest("surveys：希望雇用形態の連鎖削除", (db) => {
    const visitorId = insertVisitor(db).lastInsertRowid;
    const surveyId = insertSurvey(db, visitorId).lastInsertRowid;

    insertCertificate(db, visitorId);
    insertFollowupHistory(db, visitorId);

    insertEmploymentType(db, surveyId);
    insertEmploymentType(db, surveyId, {
        $employment_type: "契約社員"
    });

    // アンケートのみ削除する
    const result = db.prepare(`
        DELETE FROM surveys
        WHERE id = ?
    `).run(surveyId);

    assert.equal(result.changes, 1);

    const expectedCounts = {
        visitors: 1,
        visitor_certificates: 1,
        followup_histories: 1,
        surveys: 0,
        survey_employment_types: 0
    };

    for (const [table, expectedCount] of Object.entries(expectedCounts)) {
        const { count } = db.prepare(`
            SELECT COUNT(*) AS count
            FROM ${table}
        `).get();

        assert.equal(count, expectedCount);
    }

    assert.equal(
        db.prepare("PRAGMA foreign_key_check").all().length,
        0
    );
});

// 全テストの実行結果
console.log("\n------------------------------");
console.log(`全${passedTests}件のテストに成功しました。`);
console.log("------------------------------");