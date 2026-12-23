const validation = require("../utils/validation");
const { getTodayJst } = require("../utils/date");
const {
    AppError,
    ValidationError
} = require("../utils/errors");

// 次回対応予定日の編集項目
const followupDateKeys = [
    "next_followup_date"
];

// 追客履歴の編集項目
const followupHistoryKeys = [
    "contact_date",
    "contact_method",
    "staff_name",
    "content"
];

// 対応方法として許可する選択値
const allowedContactMethods = [
    "電話",
    "メール",
    "対面",
    "その他"
];

// 次回対応予定日の入力内容を検証する
function validateFollowupDate(data) {
    validation.validateObject(
        data,
        followupDateKeys,
        followupDateKeys
    );

    // 予定日の解除は明示的なnullのみ許可する
    const nextFollowupDate = validation.validateDate(
        data.next_followup_date,
        "next_followup_date",
        {
            label: "次回対応予定日"
        }
    );

    if (
        nextFollowupDate === null &&
        data.next_followup_date !== null
    ) {
        throw new ValidationError({
            next_followup_date:
                "次回対応予定日は日付またはnullを指定してください。"
        });
    }

    return nextFollowupDate;
}

// 追客履歴の入力内容を検証・正規化する
function validateFollowupHistory(data) {
    // 4項目は個別には任意とする
    validation.validateObject(
        data,
        followupHistoryKeys
    );

    const today = getTodayJst();

    const history = {
        contact_date: validation.validateDate(
            data.contact_date,
            "contact_date",
            {
                label: "対応日",
                max: today
            }
        ),

        contact_method: validation.validateChoice(
            data.contact_method,
            "contact_method",
            allowedContactMethods,
            {
                label: "対応方法"
            }
        ),

        staff_name: validation.validateText(
            data.staff_name,
            "staff_name",
            {
                label: "対応担当者",
                maxLength: 50
            }
        ),

        content: validation.validateText(
            data.content,
            "content",
            {
                label: "対応内容",
                maxLength: 1000
            }
        )
    };

    // 正規化後の全項目が未入力なら登録を拒否する
    if (
        Object.values(history).every(
            value => value === null
        )
    ) {
        throw new AppError(
            "FOLLOWUP_EMPTY",
            "対応日・対応方法・対応担当者・対応内容のいずれかを入力してください。"
        );
    }

    return history;
}

module.exports = {
    validateFollowupDate,
    validateFollowupHistory
};
