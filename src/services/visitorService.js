// Service層：見学者情報の業務処理と入力検証

class ValidationError extends Error { //バリデーションエラークラスを生成
    constructor(message) {
        super(message);
        this.name = "ValidationError";
    }
}
// テキストのバリデーション
function validateText(value, label, maxLength, required = false) {
    //value=str, label=str, maxLength=num, required=boolean
    if (value === null || value === undefined) {
        value = "";
    }

    if (typeof value !== "string") {
        throw new ValidationError(
            `${label}は文字列で入力してください。`
        );
    }

    const text = value.trim();

    if (required && text === "") {
        throw new ValidationError(
            `${label}を入力してください。`
        );
    }

    if (text.length > maxLength) {
        throw new ValidationError(
            `${label}は${maxLength}文字以内で入力してください。`
        );
    }

    return text === "" ? null : text;
}
// 日付のバリデーション
function validateDate(value, label, required = false) { 
    //value=str, label=str, required=boolean
    const text = validateText(value, label, 10, required);

    if (text === null) {
        return null;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) { //正規表現の一致確認
        throw new ValidationError(
            `${label}はYYYY-MM-DD形式で入力してください。`
        );
    }

    const date = new Date(`${text}T00:00:00.000Z`);

    if (
        text.startsWith("0000-") ||
        Number.isNaN(date.getTime()) || //無効なDateオブジェクトを確認
        date.toISOString().slice(0, 10) !== text //日付の補正有無の確認
    ) {
        throw new ValidationError(
            `${label}に正しい日付を入力してください。`
        );
    }

    return text;
}

// 外部からRepositoryを受け取り、見学者情報を処理するServiceを作成する
function createVisitorService(visitorRepository) {

    function getAllVisitors() {
        const rows = visitorRepository.findAll();

        const visitors = rows.map((row) => {
            return {
                id: row.id,
                name: row.name,
                visitDate: row.actual_visit_date ?? "－",
                staff: row.staff_name,
                visitStatus: row.visit_status,
                intention: row.usage_intention ?? "－",
                followupStatus: row.followup_status,
                nextFollowupDate: row.next_followup_date ?? "－",
                notes: row.remarks ?? "－"
            };
        });

        return visitors;
    }

    function createVisitor(data) {
        if (
            data === null ||
            typeof data !== "object" ||
            Array.isArray(data)
        ) {
            throw new ValidationError(
                "登録データが正しくありません。"
            );
        }

        const visitStatus = data.visitStatus;
        const followupStatus = data.followupStatus;

        if (!["見学予定", "見学済", "キャンセル"].includes(visitStatus)) {
            throw new ValidationError(
                "見学ステータスを正しく選択してください。"
            );
        }

        if (!["未対応", "対応中", "対応済み"].includes(followupStatus)) {
            throw new ValidationError(
                "追客ステータスを正しく選択してください。"
            );
        }

        const email = validateText(
            data.email, "メールアドレス", 254
        );

        if (
            email !== null &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            throw new ValidationError(
                "メールアドレスの形式が正しくありません。"
            );
        }

        const visitor = { //チェック済みのデータ
            name: validateText(data.name, "氏名", 50, true),
            nameKana: validateText(data.nameKana, "フリガナ", 100),
            phone: validateText(data.phone, "電話番号", 20),
            email: email,

            scheduledDate: validateDate(
                data.scheduledDate, "見学予定日", true
            ),

            actualVisitDate: validateDate(
                data.actualVisitDate, "実際の見学日",
                visitStatus === "見学済"
            ),

            staffName: validateText(
                data.staffName, "担当者", 50, true
            ),

            visitStatus: visitStatus,
            followupStatus: followupStatus,

            nextFollowupDate: validateDate(
                data.nextFollowupDate, "次回対応予定日"
            ),

            remarks: validateText(data.remarks, "備考", 500)
        };

        return visitorRepository.create(visitor);
    }

    return {
        getAllVisitors,
        createVisitor
    };
}

module.exports = {
    createVisitorService,
    ValidationError
};

const testDates = [
    "2026-12-01",
    "2026/12/01",
    "2026-02-30",
    "2026-02-29",
    "2028-02-29",
    ""
];
