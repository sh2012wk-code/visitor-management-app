const db = require("../database/database"); 

function findAll() {
    const sql = `
        SELECT
            v.id,
            v.name,
            v.actual_visit_date,
            v.staff_name,
            v.visit_status,
            s.usage_intention,
            v.followup_status,
            v.next_followup_date,
            v.remarks
        FROM visitors AS v
        LEFT JOIN surveys AS s
            ON v.id = s.visitor_id
        ORDER BY v.id ASC
    `;

    return db.prepare(sql).all();
}

module.exports = {
    findAll
};