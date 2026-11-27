const express = require("express");
const router = express.Router();

const visitors = [
    {
        id: 1,
        name: "山田太郎",
        visitDate: "2026/11/25",
        staff: "佐藤",
        visitStatus: "見学済",
        intention: "あり",
        followupStatus: "対応中",
        nextFollowupDate: "2026/12/01",
        notes: "電話予定"
    },
    {
        id: 2,
        name: "田中花子",
        visitDate: "2026/11/26",
        staff: "鈴木",
        visitStatus: "見学済",
        intention: "検討中",
        followupStatus: "未対応",
        nextFollowupDate: "2026/12/03",
        notes: "－"
    }
];

router.get("/", (req, res) => {
    res.status(200).json(visitors);
});

module.exports = router;