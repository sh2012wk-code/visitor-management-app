/**
 * テストごとに独立したインメモリDBを生成する。
 */

const { createDatabase } = require("../../src/database/connection");
const fs = require("node:fs");
const path = require("node:path");

const schemaPath = path.join(
    __dirname,
    "../../src/database/schema.sql"
);

const schema = fs.readFileSync(schemaPath, "utf8");

function createTestDatabase() {
    const db = createDatabase(":memory:");

    try {
        db.exec(schema);

        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}

module.exports = { createTestDatabase };
