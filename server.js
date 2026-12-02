const express = require("express");
const path = require("path");
const visitorRoutes = require("./src/routes/visitorRoutes");

const app = express();
const PORT = 3000;

// リクエストボディのJSONを解析する
app.use(express.json());

// 静的ファイルの配信
app.use(express.static(path.join(__dirname, "public")));

// 見学者管理APIのルーティング
app.use("/api/visitors", visitorRoutes);

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});