const { createDatabase } = require("./connection");
const path = require("node:path");
const fs = require("node:fs");

// 開発用DBの接続先を指定する
const dbPath = path.join(
    __dirname, "../../data/visitors.db"
);

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

// 共通の接続生成関数を使用する
const db = createDatabase(dbPath);

module.exports = db;
