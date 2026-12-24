const mongoose = require("mongoose");

const adminAuditSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  actorEmail: { type: String, required: true },
  actorRole: { type: String, required: true },
  action: { type: String, required: true, maxlength: 80, index: true },
  targetType: { type: String, enum: ["USER", "HOME", "BOOKING", "ROLE", "SYSTEM"], required: true },
  targetId: { type: String, default: null },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  ipAddress: { type: String, default: null },
}, { timestamps: true });

module.exports = mongoose.model("AdminAudit", adminAuditSchema);
