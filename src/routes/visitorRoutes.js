/**
 * 見学者管理APIのルーティングを定義する
 */

const express = require("express");

// 外部からControllerを受け取り、見学者管理APIのルーターを作成する
function createVisitorRoutes(visitorController) {
    const router = express.Router();

    // 見学者一覧の取得
    router.get("/", visitorController.getVisitors);

    // 見学者詳細の取得
    router.get("/:id", visitorController.getVisitorDetail);

    // 見学者情報の新規登録
    router.post("/", visitorController.createVisitor);

    // 見学者の情報更新
    router.put("/:id", visitorController.updateVisitor);

    // 見学者情報の削除
    router.delete("/:id", visitorController.deleteVisitor);

    // アンケートの新規登録
    router.post("/:id/survey", visitorController.createSurvey);

    // アンケートの更新
    router.put("/:id/survey", visitorController.updateSurvey);

    return router;
}

module.exports = {createVisitorRoutes };