require("dotenv").config({ quiet: true });
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../Models/user");
const { readHiddenInput } = require("../utils/hiddenTerminalInput");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validateEmail = (value) => {
  const email = String(value || "").trim().toLowerCase();
  return EMAIL_PATTERN.test(email) ? email : null;
};

const validatePassword = (value) => {
  const password = String(value || "");
  return password.length >= 12 && password.length <= 128;
};

async function main() {
  const email = validateEmail(process.argv[2]);
  if (!email) {
    throw new Error("Usage: npm run admin:create-super -- <existing-email>");
  }

  const password = await readHiddenInput("Enter the existing account password: ");
  if (!validatePassword(password)) {
    throw new Error("Password must contain between 12 and 128 characters.");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const existing = await User.findOne({ email });
  if (!existing) throw new Error("Super Admin must target an existing registered account.");
  if (!(await bcrypt.compare(password, existing.passwordHash))) {
    throw new Error("The supplied password does not match the existing account.");
  }
  if (existing.accountStatus === "BLOCKED") {
    throw new Error("A blocked account cannot be promoted to Super Admin.");
  }
  if (existing.role === "SUPER_ADMIN") {
    console.log(JSON.stringify({ result: "already-super-admin", email }));
  } else {
    await User.updateOne(
      { _id: existing._id, accountStatus: { $ne: "BLOCKED" } },
      { $set: { role: "SUPER_ADMIN" } },
    );
    console.log(JSON.stringify({ result: "promoted-existing-account", email }));
  }
  await mongoose.disconnect();
}

module.exports = {
  validateEmail,
  validatePassword,
  readPasswordWithoutEcho: readHiddenInput,
};

if (require.main === module) {
  main().catch((error) => {
    console.error("Super Admin setup failed:", error.message);
    process.exitCode = 1;
  });
}
