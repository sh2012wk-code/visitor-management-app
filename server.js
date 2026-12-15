const express = require("express");
const path = require("path");

const db = require("./src/database/database");

const { createVisitorRepository } = require("./src/repositories/visitorRepository");
const { createVisitorService } = require("./src/services/visitorService");
const { createVisitorController } = require("./src/controllers/visitorController");
const { createVisitorRoutes } = require("./src/routes/visitorRoutes");

const app = express();
const PORT = 3000;

// 各層の依存関係を組み立てる
const visitorRepository = createVisitorRepository(db);
const visitorService = createVisitorService(visitorRepository);
const visitorController = createVisitorController(visitorService);
const visitorRoutes = createVisitorRoutes(visitorController);

// リクエストボディのJSONを解析する
app.use(express.json());

// 静的ファイルの配信
app.use(express.static(path.join(__dirname, "public")));

// 見学者管理APIのルーティング
app.use("/api/visitors", visitorRoutes);

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});