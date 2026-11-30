const visitorRepository = require("../repositories/visitorRepository");

class ValidationError extends Error { //バリデーションエラークラスを生成
    constructor(message) {
        super(message);
        this.name = "ValidationError";
    }
}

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

module.exports = {
    getAllVisitors
};