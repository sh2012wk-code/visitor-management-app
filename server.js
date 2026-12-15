const db = require("./src/database/database");
const { createApp } = require("./app");

const PORT = 3000;

const app = createApp(db);

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
