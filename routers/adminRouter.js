const express = require("express");
const adminController = require("../controller/adminController");
const adminPropertyController = require("../controller/adminPropertyController");
const { requirePermission } = require("../utils/auth");

const router = express.Router();

router.use(requirePermission("dashboard.view"));
router.get("/", requirePermission("dashboard.view"), adminController.getDashboard);
router.get("/users", requirePermission("users.view"), adminController.getUsers);
router.get("/users/:userId", requirePermission("users.view"), adminController.getUserDetails);
router.post("/users/:userId/block", requirePermission("users.manage"), adminController.postBlockUser);
router.post("/users/:userId/unblock", requirePermission("users.manage"), adminController.postUnblockUser);
router.post("/users/:userId/role", requirePermission("roles.manage"), adminController.postChangeRole);
router.get("/properties", requirePermission("properties.manage"), adminController.getProperties);
router.get("/properties/new", requirePermission("properties.manage"), adminPropertyController.getCreateProperty);
router.post("/properties", requirePermission("properties.manage"), adminPropertyController.postCreateProperty);
router.get("/properties/:homeId/edit", requirePermission("properties.manage"), adminPropertyController.getEditProperty);
router.post("/properties/:homeId/edit", requirePermission("properties.manage"), adminPropertyController.postEditProperty);
router.get("/properties/:homeId", requirePermission("properties.manage"), adminController.getPropertyDetails);
router.post("/properties/:homeId/remove", requirePermission("properties.manage"), adminController.postRemoveProperty);
router.post("/properties/:homeId/visibility", requirePermission("properties.manage"), adminController.postSetPropertyVisibility);
router.get("/hosts", requirePermission("users.view"), adminController.getHosts);
router.get("/hosts/:userId", requirePermission("users.view"), adminController.getUserDetails);
router.get("/bookings", requirePermission("bookings.manage"), adminController.getBookings);
router.get("/bookings/:bookingId", requirePermission("bookings.manage"), adminController.getBookingDetails);
router.post("/bookings/:bookingId/cancel", requirePermission("bookings.manage"), adminController.postCancelBooking);
router.get("/permissions", requirePermission("roles.manage"), adminController.getPermissions);
router.get("/audit", requirePermission("audit.view"), adminController.getAudit);
router.get("/reports", requirePermission("dashboard.view"), adminController.getReports);
router.get("/settings", requirePermission("dashboard.view"), adminController.getSettings);

module.exports = router;
