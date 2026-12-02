/**
 * 見学者管理APIのルーティングを定義する。
 */

const express = require("express");
const visitorController = require("../controllers/visitorController");

const router = express.Router();

// 見学者一覧の取得
router.get("/", visitorController.getVisitors);

// 見学者情報の新規登録
router.post("/", visitorController.createVisitor);

module.exports = router;