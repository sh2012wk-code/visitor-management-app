const validation = require("../utils/validation");
const {
    getTodayJst,
    getCurrentMonthJst
} = require("../utils/date");

// 見学者の登録・更新で編集できる項目
const editableKeys = [
    "name",
    "name_kana",
    "gender",
    "birth_date",
    "address",
    "phone",
    "email",
    "disability_name",
    "medication",
    "seizure",
    "disability_history",
    "actual_visit_date",
    "staff_name",
    "next_followup_date",
    "remarks",
    "certificates"
];

// リクエストで受け付ける項目
const allowedKeys = [
    ...editableKeys,
    "confirm_duplicate"
];

// 新規登録時に必須となるキー
const createRequiredKeys = [
    "name",
    "actual_visit_date",
    "staff_name",
    "certificates"
];

// 見学者情報の入力内容を検証する
function validateVisitor(data, isUpdate = false) {
    // 登録・更新に応じて必須キーを切り替える
    const requiredKeys = isUpdate
        ? editableKeys
        : createRequiredKeys;

    validation.validateObject(
        data,
        allowedKeys,
        requiredKeys
    );

    // 日本時間の当日を取得する
    const today = getTodayJst();

    // 基本情報を検証し、未入力値を正規化する
    const visitor = {
        name: validation.validateText(
            data.name, "name",
            { label: "氏名", maxLength: 50, required: true }
        ),

        name_kana: validation.validateText(
            data.name_kana, "name_kana",
            { label: "フリガナ", maxLength: 100 }
        ),

        gender: validation.validateText(
            data.gender, "gender",
            { label: "性別", maxLength: 30 }
        ),

        birth_date: validation.validateDate(
            data.birth_date, "birth_date",
            { label: "生年月日", max: today }
        ),

        address: validation.validateText(
            data.address, "address",
            { label: "住所", maxLength: 300 }
        ),

        phone: validation.validateText(
            data.phone, "phone",
            { label: "電話番号", maxLength: 20 }
        ),

        email: validation.validateEmail(data.email),

        disability_name: validation.validateText(
            data.disability_name, "disability_name",
            { label: "障害名", maxLength: 200 }
        ),

        medication: validation.validateChoice(
            data.medication, "medication",
            ["有り", "無し"],
            { label: "服薬" }
        ),

        seizure: validation.validateChoice(
            data.seizure, "seizure",
            ["有り", "無し"],
            { label: "発作の有無" }
        ),

        disability_history: validation.validateText(
            data.disability_history, "disability_history",
            { label: "障害経緯及び現在の状況", maxLength: 500 }
        ),

        actual_visit_date: validation.validateDate(
            data.actual_visit_date, "actual_visit_date",
            { label: "見学日", required: true, max: today }
        ),

        staff_name: validation.validateText(
            data.staff_name, "staff_name",
            { label: "担当者", maxLength: 50, required: true }
        ),

        next_followup_date: validation.validateDate(
            data.next_followup_date, "next_followup_date",
            { label: "次回対応予定日" }
        ),

        remarks: validation.validateText(
            data.remarks, "remarks",
            { label: "備考", maxLength: 500 }
        ),
    };

    // 服薬または発作が有りの場合は障害経緯を必須とする
    if (
        visitor.medication === "有り" ||
        visitor.seizure === "有り"
    ) {
        validation.validateText(
            visitor.disability_history,
            "disability_history",
            {
                label: "障害経緯及び現在の状況",
                maxLength: 500,
                required: true
            }
        );
    }
    // 手帳情報の配列と件数を検証する
    validation.validateArray(
        data.certificates, "certificates", 3
    );

    const currentMonth = getCurrentMonthJst();

    const certificateTypes = [
        "身体障害者手帳",
        "療育手帳",
        "精神障害者保健福祉手帳"
    ];

    const certificateKeys = [
        "certificate_type",
        "certificate_grade",
        "certificate_acquired_month"
    ];
    // 更新時は手帳情報の全キーを必須とする
    const requiredCertificateKeys = isUpdate
        ? certificateKeys
        : ["certificate_type"];

    // 手帳情報を1件ずつ検証・正規化する
    const certificates = data.certificates.map(
        (certificate, index) => {
            const field = `certificates[${index}]`;

            validation.validateObject(
                certificate,
                certificateKeys,
                requiredCertificateKeys,
                field
            );

            return {
                certificate_type: validation.validateChoice(
                    certificate.certificate_type,
                    `${field}.certificate_type`,
                    certificateTypes,
                    { label: "手帳区分", required: true }
                ),

                certificate_grade: validation.validateText(
                    certificate.certificate_grade,
                    `${field}.certificate_grade`,
                    { label: "等級", maxLength: 20 }
                ),

                certificate_acquired_month: validation.validateMonth(
                    certificate.certificate_acquired_month,
                    `${field}.certificate_acquired_month`,
                    { label: "手帳取得年月", max: currentMonth }
                )
            };
        }
    );

    // 同じ手帳区分の重複を禁止する
    validation.validateUnique(
        certificates.map(certificate => certificate.certificate_type),
        "certificates"
    );

    // 重複登録確認フラグを検証する
    const confirmDuplicate = Object.hasOwn(data, "confirm_duplicate")
        ? validation.validateBoolean(
            data.confirm_duplicate,
            "confirm_duplicate"
        )
        : false;

    // 検証済みのデータをServiceへ返す
    return {
        visitor,
        certificates,
        confirmDuplicate
    };
}

module.exports = { validateVisitor };
