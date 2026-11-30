const visitorRepository = require("../repositories/visitorRepository");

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