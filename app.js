const express = require("express");
const path = require("node:path");

const {
    createVisitorRepository
} = require("./src/repositories/visitorRepository");

const {
    createVisitorService
} = require("./src/services/visitorService");

const {
    createSurveyService
} = require("./src/services/surveyService");

const {
    createFollowupService
} = require("./src/services/followupService");

const {
    createVisitorController
} = require("./src/controllers/visitorController");

const {
    createVisitorRoutes
} = require("./src/routes/visitorRoutes");

const {
    createSummaryRoutes
} = require("./src/routes/summaryRoutes");

const {
    errorHandler
} = require("./src/middlewares/errorHandler");

const { AppError } = require("./src/utils/errors");

function createApp(db) {
    const app = express();

    // 各層の依存関係を組み立てる
    const repository = createVisitorRepository(db);
    const service = createVisitorService(repository, db);
    const surveyService = createSurveyService(repository, db);
    const followupService = createFollowupService(repository, db);
    const controller = createVisitorController(service, surveyService, followupService);
    const routes = createVisitorRoutes(controller);
    const summaryRoutes = createSummaryRoutes(controller);

    // JSONの解析
    app.use(express.json());

    // 静的ファイルの配信
    app.use(express.static(
        path.join(__dirname, "public")
    ));

    // APIルーティング
    app.use("/api/visitors", routes);
    app.use("/api/summary", summaryRoutes);

    // 存在しないAPIへのアクセス
    app.use("/api", (req, res, next) => {
        next(new AppError(
            "NOT_FOUND",
            "指定されたAPIが存在しません。"
        ));
    });

    // エラー処理は最後に登録する
    app.use(errorHandler);

    return app;
}

module.exports = { createApp };
