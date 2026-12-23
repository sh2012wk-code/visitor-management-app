const validation = require("../utils/validation");
const { getTodayJst } = require("../utils/date");

// アンケートの登録・更新で編集できる項目
const editableKeys = [
    "response_date",
    "desired_income",
    "desired_occupation",
    "employment_types",
    "desired_work_location",
    "current_concerns",
    "referral_source",
    "comments"
];

// 新規登録時に必須となるキー
const createRequiredKeys = [
    "response_date",
    "employment_types"
];

// 希望雇用形態として許可する選択値
const allowedEmploymentTypes = [
    "正社員",
    "契約社員",
    "派遣社員",
    "パート/アルバイト"
];

// アンケートの入力内容を検証・正規化する
function validateSurvey(data, isUpdate = false) {
    // 登録・更新に応じて必須キーを切り替える
    const requiredKeys = isUpdate
        ? editableKeys
        : createRequiredKeys;

    validation.validateObject(
        data,
        editableKeys,
        requiredKeys
    );

    const today = getTodayJst();

    // アンケートの基本情報を検証する
    const survey = {
        response_date: validation.validateDate(
            data.response_date,
            "response_date",
            {
                label: "回答日",
                required: true,
                max: today
            }
        ),

        desired_income: validation.validateText(
            data.desired_income,
            "desired_income",
            {
                label: "希望収入",
                maxLength: 100
            }
        ),

        desired_occupation: validation.validateText(
            data.desired_occupation,
            "desired_occupation",
            {
                label: "希望職種",
                maxLength: 200
            }
        ),

        desired_work_location: validation.validateText(
            data.desired_work_location,
            "desired_work_location",
            {
                label: "希望勤務地",
                maxLength: 200
            }
        ),

        current_concerns: validation.validateText(
            data.current_concerns,
            "current_concerns",
            {
                label: "現状の不安",
                maxLength: 500
            }
        ),

        referral_source: validation.validateText(
            data.referral_source,
            "referral_source",
            {
                label: "何を見て知ったか",
                maxLength: 200
            }
        ),

        comments: validation.validateText(
            data.comments,
            "comments",
            {
                label: "自由記述",
                maxLength: 1000
            }
        )
    };

    // 希望雇用形態の配列形式・件数を検証する
    validation.validateArray(
        data.employment_types,
        "employment_types",
        4
    );

    // 各選択値を検証・正規化する
    const employmentTypes = data.employment_types.map(
        (employmentType, index) =>
            validation.validateChoice(
                employmentType,
                `employment_types[${index}]`,
                allowedEmploymentTypes,
                {
                    label: "希望雇用形態",
                    required: true
                }
            )
    );

    // 正規化後の選択値の重複を禁止する
    validation.validateUnique(
        employmentTypes,
        "employment_types"
    );

    return {
        survey,
        employmentTypes
    };
}

module.exports = { validateSurvey };