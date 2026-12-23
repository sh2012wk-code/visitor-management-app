// Service層：アンケートの登録・更新業務処理

const validation = require("../utils/validation");
const { AppError } = require("../utils/errors");
const { getNowUtc } = require("../utils/date");
const {
    withTransaction
} = require("../database/transaction");
const {
    validateSurvey
} = require("./surveyValidation");

// 外部からRepositoryとDB接続を受け取る
function createSurveyService(visitorRepository, db) {

    // 対象見学者の存在を確認する
    function requireVisitor(visitorId) {
        const visitor =
            visitorRepository.findById(visitorId);

        if (!visitor) {
            throw new AppError(
                "NOT_FOUND",
                "指定された見学者が存在しません。"
            );
        }

        return visitor;
    }

    // 回答日が見学日以降であることを確認する
    function validateResponseDate(responseDate, visitDate) {
        validation.validateDate(
            responseDate,
            "response_date",
            {
                label: "回答日",
                required: true,
                min: visitDate
            }
        );
    }

    // 希望雇用形態を1件ずつ登録する
    function saveEmploymentTypes(surveyId, employmentTypes) {
        for (const employmentType of employmentTypes) {
            visitorRepository.createEmploymentType(
                surveyId,
                employmentType
            );
        }
    }

    // 指定された見学者のアンケートを新規登録する
    function createSurvey(rawId, data) {
        const visitorId = validation.validateId(rawId);

        const {
            survey,
            employmentTypes
        } = validateSurvey(data);

        return withTransaction(db, () => {
            const visitor = requireVisitor(visitorId);

            // アンケートの重複登録を防止する
            const existingSurvey =
                visitorRepository.findSurvey(visitorId);

            if (existingSurvey) {
                throw new AppError(
                    "SURVEY_ALREADY_EXISTS",
                    "アンケートは既に登録されています。"
                );
            }

            // 回答日と見学日の整合性を確認する
            validateResponseDate(
                survey.response_date,
                visitor.actual_visit_date
            );

            const now = getNowUtc();

            // アンケートを登録してIDを取得する
            const surveyId =
                visitorRepository.createSurvey(
                    visitorId,
                    {
                        ...survey,
                        created_at: now,
                        updated_at: now
                    }
                );

            // 希望雇用形態を登録する
            saveEmploymentTypes(
                surveyId,
                employmentTypes
            );

            return {
                id: surveyId,
                visitor_id: visitorId
            };
        });
    }

    // 指定された見学者のアンケートを更新する
    function updateSurvey(rawId, data) {
        const visitorId = validation.validateId(rawId);

        const {
            survey,
            employmentTypes
        } = validateSurvey(data, true);

        return withTransaction(db, () => {
            const visitor = requireVisitor(visitorId);

            // 更新対象のアンケートを取得する
            const existingSurvey =
                visitorRepository.findSurvey(visitorId);

            if (!existingSurvey) {
                throw new AppError(
                    "NOT_FOUND",
                    "アンケートが登録されていません。"
                );
            }

            // 回答日と見学日の整合性を確認する
            validateResponseDate(
                survey.response_date,
                visitor.actual_visit_date
            );

            const surveyId = existingSurvey.id;

            // アンケートの基本情報と更新日時を更新する
            visitorRepository.updateSurvey(
                surveyId,
                {
                    ...survey,
                    updated_at: getNowUtc()
                }
            );

            // 既存の希望雇用形態を削除する
            visitorRepository.deleteEmploymentTypes(
                surveyId
            );

            // 新しい希望雇用形態を登録する
            saveEmploymentTypes(
                surveyId,
                employmentTypes
            );

            return {
                id: surveyId,
                visitor_id: visitorId
            };
        });
    }

    return {
        createSurvey,
        updateSurvey
    };
}

module.exports = { createSurveyService };