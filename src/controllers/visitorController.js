const visitorService = require("../services/visitorService");

function getVisitors(req, res) {
    try {
        const visitors = visitorService.getAllVisitors();

        res.status(200).json(visitors);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "見学者情報の取得に失敗しました。"
        });
    }
}

module.exports = {
    getVisitors
};