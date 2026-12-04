/**
 * 新仕様に対応した動作確認用データを登録する。
 */

const db = require("./database");

try {
    db.exec("BEGIN IMMEDIATE");

    try {
        // 登録済みデータの重複を防止する
        const tables = [
            "visitors",
            "surveys",
            "followup_histories",
            "visitor_certificates",
            "survey_employment_types"
        ];

        for (const table of tables) {
            const { count } = db.prepare(
                `SELECT COUNT(*) AS count FROM ${table}`
            ).get();

            if (count !== 0) {
                throw new Error(`${table}に登録済みデータがあります`);
            }
        }

        // 見学者情報の登録
        const insertVisitor = db.prepare(`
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
        `);

        // 任意項目の初期値
        const optionalDefaults = {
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
            $next_followup_date: null,
            $remarks: null
        };

        // 見学者を登録し、自動採番されたIDを返す
        const addVisitor = (visitor) => {
            return insertVisitor.run({
                ...optionalDefaults,
                ...visitor
            }).lastInsertRowid;
        };

        const visitorAId = addVisitor({
            $name: "山田 太郎",
            $name_kana: "ヤマダ タロウ",
            $gender: "男性",
            $birth_date: "1995-04-15",
            $address: "テスト市サンプル町1-1",
            $phone: "000-0000-0000",
            $email: "yamada@example.com",
            $disability_name: "身体障害・精神障害",
            $medication: "有り",
            $seizure: "無し",
            $disability_history: "通院を継続し、服薬により症状は安定している。",
            $actual_visit_date: "2026-12-01",
            $staff_name: "佐藤",
            $next_followup_date: "2026-12-07",
            $remarks: "事務職への就職を希望している。"
        });

        const visitorBId = addVisitor({
            $name: "田中 花子",
            $name_kana: "タナカ ハナコ",
            $gender: "女性",
            $email: "tanaka@example.com",
            $actual_visit_date: "2026-12-02",
            $staff_name: "鈴木"
        });

        const visitorCId = addVisitor({
            $name: "佐々木 健",
            $actual_visit_date: "2026-12-03",
            $staff_name: "佐藤"
        });

        // 手帳情報の登録
        const insertCertificate = db.prepare(`
            INSERT INTO visitor_certificates (
                visitor_id,
                certificate_type,
                certificate_grade,
                certificate_acquired_month
            ) VALUES (?, ?, ?, ?)
        `);
        
        const certificates = [
            [visitorAId, "身体障害者手帳", "2級", "2020-04"],
            [visitorAId, "精神障害者保健福祉手帳", "3級", "2023-06"],
            [visitorBId, "療育手帳", "B2", null]
        ];

        for (const certificate of certificates) {
            insertCertificate.run(...certificate);
        }

        // アンケート情報の登録
        const insertSurvey = db.prepare(`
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
        `);
        
        const surveyOptionalDefaults = {
            $desired_income: null,
            $desired_occupation: null,
            $desired_work_location: null,
            $current_concerns: null,
            $referral_source: null,
            $comments: null
        };

        // アンケートを登録し、自動採番されたIDを返す
        const addSurvey = (survey) => {
            return insertSurvey.run({
                ...surveyOptionalDefaults,
                ...survey
            }).lastInsertRowid;
        };

        const surveyAId = addSurvey({
            $visitor_id: visitorAId,
            $response_date: "2026-12-01",
            $desired_income: "月給20万円以上",
            $desired_occupation: "事務職",
            $desired_work_location: "大阪市内",
            $current_concerns: "体調と仕事の両立",
            $referral_source: "インターネットで検索し、ホームページを閲覧",
            $comments: "在宅勤務も検討したい。"
        });

        const surveyBId = addSurvey({
            $visitor_id: visitorBId,
            $response_date: "2026-12-02",
            $desired_income: "時給1,200円以上",
            $desired_occupation: "販売職",
            $referral_source: "職業訓練中の案内"
        });

        // 希望雇用形態の登録
        const insertEmploymentType = db.prepare(`
            INSERT INTO survey_employment_types (
                survey_id,
                employment_type
            ) VALUES (?, ?)
        `);
        
        const employmentTypes = [
            [surveyAId, "正社員"],
            [surveyAId, "契約社員"],
            [surveyBId, "派遣社員"],
            [surveyBId, "パート/アルバイト"]
        ];

        for (const employmentType of employmentTypes) {
            insertEmploymentType.run(...employmentType);
        }

        // 追客履歴の登録
        // 追客履歴の登録
        const insertFollowupHistory = db.prepare(`
            INSERT INTO followup_histories (
                visitor_id,
                contact_date,
                contact_method,
                staff_name,
                content
            ) VALUES (?, ?, ?, ?, ?)
        `);
        
        const followupHistories = [
            [
                visitorAId,
                "2026-12-02",
                "電話",
                "佐藤",
                "見学後の感想を確認し、今後の利用について案内した。"
            ],
            [
                visitorAId,
                "2026-12-04",
                "メール",
                null,
                "利用に関する追加資料を送付した。"
            ]
        ];
        
        for (const history of followupHistories) {
            insertFollowupHistory.run(...history);
        }

        db.exec("COMMIT");

        console.log("テストデータの登録成功");

    } catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }

} finally {
    db.close();
}