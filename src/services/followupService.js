// Service層：追客関連の業務処理

const validation = require("../utils/validation");
const { AppError } = require("../utils/errors");
const { getNowUtc } = require("../utils/date");

const {
    withTransaction
} = require("../database/transaction");

const {
    validateFollowupDate,
    validateFollowupHistory
} = require("./followupValidation");

// 外部からRepositoryとDB接続を受け取る
function createFollowupService(visitorRepository, db) {

    // 指定された見学者の次回対応予定日を更新する
    function updateFollowupDate(rawId, data) {
        const visitorId = validation.validateId(rawId);

        const nextFollowupDate =
            validateFollowupDate(data);

        // 予定日と更新日時のみを変更する
        const changes =
            visitorRepository.updateFollowupDate(
                visitorId,
                nextFollowupDate,
                getNowUtc()
            );

        // 更新件数から見学者の存在を確認する
        if (changes === 0) {
            throw new AppError(
                "NOT_FOUND",
                "指定された見学者が存在しません。"
            );
        }

        return {
            id: visitorId,
            next_followup_date: nextFollowupDate
        };
    }

    // 指定された見学者の追客履歴を登録する
    function createFollowupHistory(rawId, data) {
        const visitorId = validation.validateId(rawId);

        const history =
            validateFollowupHistory(data);

        return withTransaction(db, () => {

            // 対象見学者の存在と見学日を確認する
            const visitor =
                visitorRepository.findById(visitorId);

            if (!visitor) {
                throw new AppError(
                    "NOT_FOUND",
                    "指定された見学者が存在しません。"
                );
            }

            // 対応日が入力されている場合のみ下限を検証する
            if (history.contact_date !== null) {
                validation.validateDate(
                    history.contact_date,
                    "contact_date",
                    {
                        label: "対応日",
                        min: visitor.actual_visit_date
                    }
                );
            }

            const now = getNowUtc();

            // 追客履歴を登録してIDを取得する
            const historyId =
                visitorRepository.createFollowupHistory(
                    visitorId,
                    {
                        ...history,
                        created_at: now,
                        updated_at: now
                    }
                );

            return {
                id: historyId,
                visitor_id: visitorId
            };
        });
    }

    return {
        updateFollowupDate,
        createFollowupHistory
    };
}

module.exports = { createFollowupService };
