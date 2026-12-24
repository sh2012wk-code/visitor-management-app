// Service層：見学者情報の業務処理と入力検証

const validation = require("../utils/validation");
const { AppError } = require("../utils/errors");
const {
    normalizeTimestamp,
    getNowUtc,
    getCurrentMonthJst
} = require("../utils/date");

const {
    withTransaction
} = require("../database/transaction");

const {
    validateVisitor
} = require("./visitorValidation");

// 外部からRepositoryを受け取り、見学者情報を処理するServiceを作成する
function createVisitorService(visitorRepository, db) {

    // 検索条件を検証し、見学者一覧と取得件数を返す。
    function getAllVisitors(query) {
        // 許可された検索項目のみ受け付ける
        validation.validateObject(query, [
            "keyword",
            "visit_date"
        ]);
        // 検索条件の検証・未入力値の正規化
        const keyword = validation.validateText(
            query.keyword,
            "keyword",
            { label: "キーワード", maxLength: 100 }
        );

        const visit_date = validation.validateDate(
            query.visit_date,
            "visit_date",
            { label: "見学日" }
        );
        // 検証済みの検索条件でデータを取得する
        const items = visitorRepository.findAll({
            keyword,
            visit_date
        });
        // API仕様に合わせて取得結果と件数を返す
        return {
            items,
            count: items.length
        };
    }

    // 全登録者数と当月の見学者数を取得する
    function getSummary(query) {
        // 集計APIはクエリパラメーターを受け付けない
        validation.validateObject(query, []);

        const currentMonth = getCurrentMonthJst();

        return visitorRepository.getSummary(
            currentMonth
        );
    }

    // 指定された見学者の詳細情報を取得する
    function getVisitorDetail(rawId) {

        const id = validation.validateId(rawId);
        const visitor = visitorRepository.findById(id);

        // 対象の見学者が存在しない場合は404エラーとする
        if (!visitor) {
            throw new AppError(
                "NOT_FOUND" ,
                "指定された見学者が存在しません。"
            );
        }
        // 手帳情報とアンケート情報を取得する
        const certificates = visitorRepository.findCertificates(id);
        const survey = visitorRepository.findSurvey(id);

        let surveyDetail = null;

        if (survey) {
            const rows = visitorRepository.findEmploymentTypes(survey.id);

            surveyDetail = {
                ...survey,
                created_at: normalizeTimestamp(survey.created_at),
                updated_at: normalizeTimestamp(survey.updated_at),
                employment_types: rows.map(row => row.employment_type)
            };
        }

        // 追客履歴を取得し、日時形式を統一する
        const followupHistories = visitorRepository
            .findFollowupHistories(id)
            .map(history => ({
                ...history,
                created_at: normalizeTimestamp(history.created_at),
                updated_at: normalizeTimestamp(history.updated_at)
            }));

        // API仕様に合わせて関連情報をまとめる
        return {
            visitor: {
                ...visitor,
                created_at: normalizeTimestamp(visitor.created_at),
                updated_at: normalizeTimestamp(visitor.updated_at),
                certificates
            },
            survey: surveyDetail,
            followup_histories: followupHistories
        };
    } // getVisitorDetail()の終了

    // 見学者情報を新規登録する
    function createVisitor(data) {
        // 入力内容を検証・正規化する
        const {
            visitor,
            certificates,
            confirmDuplicate
        } = validateVisitor(data);

        return withTransaction(db, () => {
            // 同一氏名・同一見学日の重複候補を確認する
            const duplicate = visitorRepository.findDuplicate(
                visitor.name,
                visitor.actual_visit_date
            );

            if (duplicate && !confirmDuplicate) {
                throw new AppError(
                    "DUPLICATE_VISITOR",
                    "同一氏名・同一見学日の見学者が既に登録されています。"
                );
            }

            // 登録日時と更新日時を同じUTC日時で設定する
            const now = getNowUtc();

            // 見学者基本情報を登録し、採番されたIDを取得する
            const visitorId = visitorRepository.create({
                ...visitor,
                created_at: now,
                updated_at: now
            });

            // 登録した見学者に手帳情報を関連付ける
            for (const certificate of certificates) {
                visitorRepository.createCertificate(
                    visitorId,
                    certificate
                );
            }

            return visitorId;
        });
    }

    // 指定された見学者の情報を更新する
    function updateVisitor(rawId, data) {
        // 更新対象IDと入力内容を検証する
        const id = validation.validateId(rawId);

        const {
            visitor,
            certificates,
            confirmDuplicate
        } = validateVisitor(data, true);

        return withTransaction(db, () => {
            // 更新対象の存在を確認する
            const currentVisitor = visitorRepository.findById(id);

            if (!currentVisitor) {
                throw new AppError(
                    "NOT_FOUND",
                    "指定された見学者が存在しません。"
                );
            }

            // 更新対象自身を除外して重複を確認する
            const duplicate = visitorRepository.findDuplicate(
                visitor.name,
                visitor.actual_visit_date,
                id
            );

            if (duplicate && !confirmDuplicate) {
                throw new AppError(
                    "DUPLICATE_VISITOR",
                    "同一氏名・同一見学日の見学者が既に登録されています。"
                );
            }

            // 見学日を変更する場合は関連日付との整合性を確認する
            if (
                visitor.actual_visit_date !== currentVisitor.actual_visit_date
                && visitorRepository.hasVisitDateConflict(
                    id,
                    visitor.actual_visit_date
                )
            ) {
                throw new AppError(
                    "VISIT_DATE_CONFLICT",
                    "変更後の見学日がアンケート回答日または追客対応日より後になっています。"
                );
            }

            // 基本情報と更新日時を更新する
            visitorRepository.update(id, {
                ...visitor,
                updated_at: getNowUtc()
            });

            // 既存の手帳情報を削除する
            visitorRepository.deleteCertificates(id);

            // 新しい手帳情報を登録する
            for (const certificate of certificates) {
                visitorRepository.createCertificate(
                    id,
                    certificate
                );
            }

            return id;
        });
    }

    // 指定された見学者と関連情報を削除する
    function deleteVisitor(rawId) {
        // 削除対象IDを検証する
        const id = validation.validateId(rawId);

        // 削除処理を実行し、対象の存在を確認する
        const changes = visitorRepository.deleteById(id);

        if (changes === 0) {
            throw new AppError(
                "NOT_FOUND",
                "指定された見学者が存在しません。"
            );
        }

        return id;
    }

    return {
        getAllVisitors,
        getVisitorDetail,
        createVisitor,
        updateVisitor,
        deleteVisitor,
        getSummary
    };
}

module.exports = { createVisitorService };
