const express = require("express");
const storeController = require("../controller/storeController");

const homeSearchRouter = express.Router();
homeSearchRouter.get("/api/homes/search", storeController.getHomeSearch);

module.exports = homeSearchRouter;
