// schema.sqlを実行してテーブルを構築する

const db = require("./database");
const fs = require("node:fs");
const path = require("node:path");

const schemaPath = path.join(__dirname, "schema.sql");

const schema = fs.readFileSync(schemaPath, "utf8");

db.exec(schema);

console.log("データベースの初期化が完了しました。");

db.close();