// External Module
const express = require("express");
const hostRouter = express.Router();

// Local Module
const hostController = require("../controller/hostController");
const { requirePermission } = require("../utils/auth");

hostRouter.get("/host-home-list", requirePermission("homes.viewOwn"), hostController.getHostHomes);

hostRouter.get("/add-home", requirePermission("properties.manage"), (req, res) => {
  res.redirect("/admin/properties/new");
});
hostRouter.post("/add-home", requirePermission("properties.manage"), (req, res) => {
  res.redirect(303, "/admin/properties/new");
});
hostRouter.get("/edit-home/:homeId", requirePermission("properties.manage"), (req, res) => {
  res.redirect(`/admin/properties/${encodeURIComponent(req.params.homeId)}/edit`);
});
hostRouter.post("/edit-home", requirePermission("properties.manage"), (req, res) => {
  const homeId = String(req.body && req.body.id || "");
  if (!homeId) return res.redirect("/admin/properties");
  return res.redirect(303, `/admin/properties/${encodeURIComponent(homeId)}/edit`);
});
hostRouter.post("/delete-home/:homeId", requirePermission("properties.manage"), (req, res) => {
  res.redirect(`/admin/properties/${encodeURIComponent(req.params.homeId)}`);
});

module.exports = hostRouter;