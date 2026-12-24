const AdminAudit = require("../Models/adminAudit");

const recordAdminAction = async (req, action, targetType, targetId = null, details = {}) => {
  const safeDetails = details && typeof details === "object" ? details : {};
  await AdminAudit.create({
    actorId: req.user.id,
    actorEmail: req.session.user?.email || "unknown",
    actorRole: req.user.role,
    action,
    targetType,
    targetId: targetId ? String(targetId) : null,
    details: safeDetails,
    ipAddress: req.ip || null,
  });
};

module.exports = { recordAdminAction };
