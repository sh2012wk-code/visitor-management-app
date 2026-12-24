const assert = require("node:assert/strict");
const { once } = require("node:events");
const path = require("node:path");

const { createApp } = require("../../app");

const {
    createTestDatabase
} = require("../helpers/createTestDatabase");

const {
    createVisitorRepository
} = require("../../src/repositories/visitorRepository");

const {
    createVisitorService
} = require("../../src/services/visitorService");

const {
    createSurveyService
} = require("../../src/services/surveyService");

const {
    createFollowupService
} = require("../../src/services/followupService");

const {
    getTodayJst
} = require("../../src/utils/date");

const PORT = 3001;

// 画面操作確認用の架空データを登録する
function seedFrontendTestData(db) {
    const repository = createVisitorRepository(db);
    const visitorService = createVisitorService(repository, db);
    const surveyService = createSurveyService(repository, db);
    const followupService = createFollowupService(repository, db);

    const today = getTodayJst();

    // 前月末の日付を取得する
    const previousMonthDate = new Date(
        `${today.slice(0, 7)}-01T00:00:00.000Z`
    );

    previousMonthDate.setUTCDate(0);

    const previousMonthEnd = previousMonthDate
        .toISOString()
        .slice(0, 10);

    // A：関連情報が登録されている見学者
    const visitorIdA = visitorService.createVisitor({
        name: "テスト利用者A",
        name_kana: "テストリヨウシャエー",
        gender: "男性",
        birth_date: "1990-04-01",
        address: "テスト住所",
        phone: "000-0000-0000",
        email: "visitor-a@example.com",
        disability_name: "テスト障害名",
        medication: "有り",
        seizure: "無し",
        disability_history: "画面表示確認用の架空データです。",
        actual_visit_date: today,
        staff_name: "テスト担当者A",
        next_followup_date: today,
        remarks: "詳細表示の確認用です。\n改行も確認します。",
        certificates: [
            {
                certificate_type: "身体障害者手帳",
                certificate_grade: "2級",
                certificate_acquired_month: "2020-04"
            },
            {
                certificate_type: "療育手帳",
                certificate_grade: "B"
            }
        ]
    });

    // B：手帳情報のみ登録されている見学者
    visitorService.createVisitor({
        name: "テスト利用者B",
        name_kana: "テストリヨウシャビー",
        actual_visit_date: today,
        staff_name: "テスト担当者B",
        certificates: [
            {
                certificate_type: "精神障害者保健福祉手帳",
                certificate_grade: "3級"
            }
        ]
    });

    // C：前月に見学した最小構成の見学者
    visitorService.createVisitor({
        name: "テスト利用者C",
        name_kana: "テストリヨウシャシー",
        actual_visit_date: previousMonthEnd,
        staff_name: "テスト担当者A",
        certificates: []
    });

    // Aのアンケート情報を登録する
    surveyService.createSurvey(
        String(visitorIdA),
        {
            response_date: today,
            desired_income: "月給20万円",
            desired_occupation: "事務職",
            employment_types: [
                "正社員",
                "契約社員"
            ],
            desired_work_location: "テスト勤務地",
            current_concerns: "画面表示確認用",
            referral_source: "インターネット",
            comments: "アンケートのテストデータです。"
        }
    );

    // Aの追客履歴を登録する
    followupService.createFollowupHistory(
        String(visitorIdA),
        {
            contact_date: today,
            contact_method: "電話",
            staff_name: "テスト担当者A",
            content: "電話で対応しました。"
        }
    );

    // 対応日が未入力の履歴も用意する
    followupService.createFollowupHistory(
        String(visitorIdA),
        {
            contact_method: "メール",
            content: "メールで対応しました。"
        }
    );

    // 初期データの集計結果を確認する
    const summary = visitorService.getSummary({});

    assert.equal(summary.total_count, 3);
    assert.equal(summary.monthly_visit_count, 2);

    assert.equal(db.isTransaction, false);
}

// 画面操作確認専用のサーバーを起動する
async function startFrontendTestServer() {
    const db = createTestDatabase();
    let server;

    try {
        seedFrontendTestData(db);

        const app = createApp(db);

        // 画面テスト専用ページはインメモリDBの起動時のみ配信する。
        app.get("/__test/frontend", (req, res) => {
            res.sendFile(path.join(__dirname, "frontendSmoke.html"));
        });

        app.get("/__test/frontend.js", (req, res) => {
            res.sendFile(path.join(__dirname, "frontendSmoke.js"));
        });

        // 開発用DBのモジュールが読み込まれていないこと
        assert.equal(
            require.cache[
                require.resolve("../../src/database/database")
            ],
            undefined
        );

        // テスト用ポートで待ち受ける
        server = app.listen(PORT, "127.0.0.1");

        await once(server, "listening");

        console.log("画面テストサーバーを起動しました。");
        console.log(`URL: http://localhost:${PORT}`);
        console.log("DB: インメモリDB");
        console.log("初期データ: 全3名・当月2名");
        console.log("停止するには Ctrl + C を押してください。");

        // 停止シグナルを受け取るまで待機する
        await new Promise(resolve => {
            process.once("SIGINT", resolve);
            process.once("SIGTERM", resolve);
        });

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

    console.log("画面テストサーバーを停止しました。");
}

startFrontendTestServer().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
