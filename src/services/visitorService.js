// Service層：見学者情報の業務処理と入力検証

const validation = require("../utils/validation");
const { AppError } = require("../utils/errors");
const { normalizeTimestamp } = require("../utils/date");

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
        getVisitorDetail,
        createVisitor
    };
}

module.exports = {
    createVisitorService,
    ValidationError
};
