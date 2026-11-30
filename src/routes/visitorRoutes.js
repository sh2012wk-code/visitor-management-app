const express = require("express");
const visitorController = require("../controllers/visitorController");

const router = express.Router();

router.get("/", visitorController.getVisitors); //関数を渡す

module.exports = router;