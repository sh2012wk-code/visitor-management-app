const express = require("express");
const path = require("path");
const visitorRoutes = require("./src/routes/visitorRoutes");

const app = express();
const PORT = 3000;

app.use(express.static(path.join(__dirname, "public")));

app.use("/api/visitors", visitorRoutes);

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});