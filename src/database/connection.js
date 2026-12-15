/**
 * 指定された接続先のSQLiteデータベースを生成する。
 */

const { DatabaseSync } = require("node:sqlite");

function createDatabase(dbPath) {
    const db = new DatabaseSync(dbPath);

    try {
        db.exec("PRAGMA foreign_keys = ON");

        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}

module.exports = { createDatabase };