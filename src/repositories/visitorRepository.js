/**
 * 指定されたDB接続を使用するRepositoryを生成する。
 */
function createVisitorRepository(db) {

    /**
     * 検索条件に一致する見学者情報を取得する。
     * 検索条件が指定されていない場合は全件取得する。
     */
    function findAll({ keyword = null, visit_date = null } = {}) {
        // 検索条件式と検索値を分離する
        const conditions = [];
        const params = [];

        let sql = `
            SELECT
                id,
                name,
                name_kana,
                actual_visit_date,
                staff_name,
                next_followup_date
            FROM visitors
        `;

        // 氏名・フリガナ・担当者の部分一致検索
        if (keyword !== null) {
            // LIKEの特殊文字をエスケープする
            const escapedKeyword = keyword.replace(/[\\%_]/g, "\\$&");
            const pattern = `%${escapedKeyword}%`;

            // 氏名・フリガナ・担当者のいずれかに一致する条件
            conditions.push(`(
                name LIKE ? ESCAPE '\\'
                OR name_kana LIKE ? ESCAPE '\\'
                OR staff_name LIKE ? ESCAPE '\\'
            )`);

            params.push(pattern, pattern, pattern);
        }

        // 見学日の完全一致検索
        if (visit_date !== null) {
            conditions.push("actual_visit_date = ?");
            params.push(visit_date);
        }

        // 指定された検索条件をANDで結合する
        if (conditions.length > 0) {
            sql += " WHERE " + conditions.join(" AND ");
        }
        // 見学日降順・同日はID降順
        sql += " ORDER BY actual_visit_date DESC, id DESC";

        // 検索値をパラメータとして渡し、取得結果を配列としてServiceに返す
        return db.prepare(sql).all(...params);
    }

    // 指定されたIDの見学者基本情報を取得する
    function findById(id) {
        const sql = `
            SELECT
                id,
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
                remarks,
                created_at,
                updated_at
            FROM visitors
            WHERE id = ?
        `;

        return db.prepare(sql).get(id);
    }

    // 指定された見学者の手帳情報を定義順で取得する
    function findCertificates(visitorId) {
        const sql = `
            SELECT
                certificate_type,
                certificate_grade,
                certificate_acquired_month
            FROM visitor_certificates
            WHERE visitor_id = ?
            ORDER BY CASE certificate_type
                WHEN '身体障害者手帳' THEN 1
                WHEN '療育手帳' THEN 2
                WHEN '精神障害者保健福祉手帳' THEN 3
            END
        `;

        return db.prepare(sql).all(visitorId);
    }

    // 指定された見学者のアンケート情報を取得する
    function findSurvey(visitorId) {
        const sql = `
            SELECT
                id,
                visitor_id,
                response_date,
                desired_income,
                desired_occupation,
                desired_work_location,
                current_concerns,
                referral_source,
                comments,
                created_at,
                updated_at
            FROM surveys
            WHERE visitor_id = ?
        `;

        return db.prepare(sql).get(visitorId);
    }

    // 指定されたアンケートの希望雇用形態を定義順で取得する
    function findEmploymentTypes(surveyId) {
        const sql = `
            SELECT
                employment_type
            FROM survey_employment_types
            WHERE survey_id = ?
            ORDER BY CASE employment_type
                WHEN '正社員' THEN 1
                WHEN '契約社員' THEN 2
                WHEN '派遣社員' THEN 3
                WHEN 'パート/アルバイト' THEN 4
            END
        `;

        return db.prepare(sql).all(surveyId);
    }

    // 指定された見学者の追客履歴を取得する
    function findFollowupHistories(visitorId) {
        const sql = `
            SELECT
                id,
                visitor_id,
                contact_date,
                contact_method,
                staff_name,
                content,
                created_at,
                updated_at
            FROM followup_histories
            WHERE visitor_id = ?
            ORDER BY
                contact_date DESC NULLS LAST,
                julianday(created_at) DESC,
                id DESC
        `;

        return db.prepare(sql).all(visitorId);
    }

    // 見学者基本情報を登録し、採番されたIDを返す
    function create(visitor) {
        const sql = `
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
                remarks,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const result = db.prepare(sql).run(
            visitor.name,
            visitor.name_kana,
            visitor.gender,
            visitor.birth_date,
            visitor.address,
            visitor.phone,
            visitor.email,
            visitor.disability_name,
            visitor.medication,
            visitor.seizure,
            visitor.disability_history,
            visitor.actual_visit_date,
            visitor.staff_name,
            visitor.next_followup_date,
            visitor.remarks,
            visitor.created_at,
            visitor.updated_at
        );

        return result.lastInsertRowid;
    }

    // 指定された見学者の基本情報を更新する
    function update(id, visitor) {
        const sql = `
            UPDATE visitors
            SET
                name = ?,
                name_kana = ?,
                gender = ?,
                birth_date = ?,
                address = ?,
                phone = ?,
                email = ?,
                disability_name = ?,
                medication = ?,
                seizure = ?,
                disability_history = ?,
                actual_visit_date = ?,
                staff_name = ?,
                next_followup_date = ?,
                remarks = ?,
                updated_at = ?
            WHERE id = ?
        `;

        const result = db.prepare(sql).run(
            visitor.name,
            visitor.name_kana,
            visitor.gender,
            visitor.birth_date,
            visitor.address,
            visitor.phone,
            visitor.email,
            visitor.disability_name,
            visitor.medication,
            visitor.seizure,
            visitor.disability_history,
            visitor.actual_visit_date,
            visitor.staff_name,
            visitor.next_followup_date,
            visitor.remarks,
            visitor.updated_at,
            id
        );

        return result.changes;
    }

    // 指定された見学者と関連情報を削除する
    function deleteById(id) {
        const sql = `
            DELETE FROM visitors
            WHERE id = ?
        `;

        const result = db.prepare(sql).run(id);

        return result.changes;
    }

    // 指定された見学者の手帳情報を1件登録する
    function createCertificate(visitorId, certificate) {
        const sql = `
            INSERT INTO visitor_certificates (
                visitor_id,
                certificate_type,
                certificate_grade,
                certificate_acquired_month
            )
            VALUES (?, ?, ?, ?)
        `;

        db.prepare(sql).run(
            visitorId,
            certificate.certificate_type,
            certificate.certificate_grade,
            certificate.certificate_acquired_month
        );
    }

    // 指定された見学者の手帳情報をすべて削除する
    function deleteCertificates(visitorId) {
        const sql = `
            DELETE FROM visitor_certificates
            WHERE visitor_id = ?
        `;

        const result = db.prepare(sql).run(visitorId);

        return result.changes;
    }

    // 同一氏名・同一見学日の重複登録候補を取得する
    function findDuplicate(name, visitDate, excludeId = null) {
        let sql = `
            SELECT id
            FROM visitors
            WHERE name = ?
                AND actual_visit_date = ?
        `;

        const params = [name, visitDate];

        // 更新時は更新対象自身を重複検索から除外する
        if (excludeId !== null) {
            sql += " AND id <> ?";
            params.push(excludeId);
        }

        sql += " LIMIT 1";

        return db.prepare(sql).get(...params);
    }

    // 変更後の見学日と既存の関連日付との競合を確認する
    function hasVisitDateConflict(visitorId, visitDate) {
        const sql = `
            SELECT (
                EXISTS (
                    SELECT 1
                    FROM surveys
                    WHERE visitor_id = ?
                        AND response_date < ?
                )
                OR EXISTS (
                    SELECT 1
                    FROM followup_histories
                    WHERE visitor_id = ?
                        AND contact_date IS NOT NULL
                        AND contact_date < ?
                )
            ) AS has_conflict
        `;

        const result = db.prepare(sql).get(
            visitorId,
            visitDate,
            visitorId,
            visitDate
        );

        return Boolean(result.has_conflict);
    }

    // 指定された見学者のアンケートを登録する
    function createSurvey(visitorId, survey) {
        const sql = `
            INSERT INTO surveys (
                visitor_id,
                response_date,
                desired_income,
                desired_occupation,
                desired_work_location,
                current_concerns,
                referral_source,
                comments,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const result = db.prepare(sql).run(
            visitorId,
            survey.response_date,
            survey.desired_income,
            survey.desired_occupation,
            survey.desired_work_location,
            survey.current_concerns,
            survey.referral_source,
            survey.comments,
            survey.created_at,
            survey.updated_at
        );

        return result.lastInsertRowid;
    }

    // 指定されたアンケートの情報を更新する
    function updateSurvey(surveyId, survey) {
        const sql = `
            UPDATE surveys
            SET
                response_date = ?,
                desired_income = ?,
                desired_occupation = ?,
                desired_work_location = ?,
                current_concerns = ?,
                referral_source = ?,
                comments = ?,
                updated_at = ?
            WHERE id = ?
        `;

        const result = db.prepare(sql).run(
            survey.response_date,
            survey.desired_income,
            survey.desired_occupation,
            survey.desired_work_location,
            survey.current_concerns,
            survey.referral_source,
            survey.comments,
            survey.updated_at,
            surveyId
        );

        return result.changes;
    }

    // 指定されたアンケートの希望雇用形態を1件登録する
    function createEmploymentType(surveyId, employmentType) {
        const sql = `
            INSERT INTO survey_employment_types (
                survey_id,
                employment_type
            )
            VALUES (?, ?)
        `;

        db.prepare(sql).run(
            surveyId,
            employmentType
        );
    }

    // 指定されたアンケートの希望雇用形態をすべて削除する
    function deleteEmploymentTypes(surveyId) {
        const sql = `
            DELETE FROM survey_employment_types
            WHERE survey_id = ?
        `;

        const result = db.prepare(sql).run(surveyId);

        return result.changes;
    }

    // 指定された見学者の次回対応予定日を更新する
    function updateFollowupDate(
        id,
        nextFollowupDate,
        updatedAt
    ) {
        const sql = `
            UPDATE visitors
            SET
                next_followup_date = ?,
                updated_at = ?
            WHERE id = ?
        `;

        const result = db.prepare(sql).run(
            nextFollowupDate,
            updatedAt,
            id
        );

        return result.changes;
    }

    // 指定された見学者の追客履歴を登録する
    function createFollowupHistory(visitorId, history) {
        const sql = `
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
        `;

        const result = db.prepare(sql).run(
            visitorId,
            history.contact_date,
            history.contact_method,
            history.staff_name,
            history.content,
            history.created_at,
            history.updated_at
        );

        return result.lastInsertRowid;
    }

    // 全登録者数と当月の見学者数を取得する
    function getSummary(currentMonth) {
        const sql = `
            SELECT
                COUNT(*) AS total_count,
                COUNT(
                    CASE
                        WHEN substr(actual_visit_date, 1, 7) = ?
                        THEN 1
                    END
                ) AS monthly_visit_count
            FROM visitors
        `;

        return db.prepare(sql).get(currentMonth);
    }

    return {
        findAll,             // 一覧・検索
        findById,            // 見学者基本情報
        findCertificates,    // 手帳情報
        findSurvey,          // アンケート情報
        findEmploymentTypes, // 希望雇用形態
        findFollowupHistories, //追客履歴
        create,               // 新規登録
        update,                // 既存データ更新
        deleteById,            //見学者削除
        createCertificate,   //手帳情報登録
        deleteCertificates,     //手帳情報削除
        findDuplicate,        //重複確認
        hasVisitDateConflict,    // 日付競合確認
        createSurvey,          // アンケート登録
        updateSurvey,          // アンケート更新
        createEmploymentType,  // 希望雇用形態登録
        deleteEmploymentTypes,  // 希望雇用形態削除
        updateFollowupDate,     // 次回対応予定日更新
        createFollowupHistory,   // 追客履歴登録
        getSummary              //  簡易集計
    };
}

module.exports = {createVisitorRepository};