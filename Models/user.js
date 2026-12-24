const mongoose = require("mongoose");

const ROLES = ["SUPER_ADMIN", "ADMIN", "HOST", "USER"];
const ACCOUNT_STATUSES = ["ACTIVE", "BLOCKED"];

const userSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  passwordResetTokenHash: {
    type: String,
    default: undefined,
    select: false,
  },
  passwordResetExpiresAt: {
    type: Date,
    default: undefined,
    select: false,
  },
  role: {
    type: String,
    enum: ROLES,
    default: "USER",
  },
  accountStatus: {
    type: String,
    enum: ACCOUNT_STATUSES,
    default: "ACTIVE",
  },
}, { timestamps: true });

userSchema.statics.ROLES = ROLES;
userSchema.statics.ACCOUNT_STATUSES = ACCOUNT_STATUSES;

module.exports = mongoose.model("User", userSchema);
