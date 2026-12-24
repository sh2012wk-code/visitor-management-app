/**
 * 簡易集計APIのルーティングを定義する。
 */

const express = require("express");

// 外部からControllerを受け取り、集計用ルーターを作成する
function createSummaryRoutes(visitorController) {
    const router = express.Router();

    // 全登録者数・当月の見学者数を取得する
    router.get("/", visitorController.getSummary);

    return router;
}

module.exports = { createSummaryRoutes };
