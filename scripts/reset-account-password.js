const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../Models/user");
const { readHiddenInput } = require("../utils/hiddenTerminalInput");
const readline = require("node:readline/promises");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;
const BCRYPT_ROUNDS = 12;

const normalizeEmail = (email) => {
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  return EMAIL_PATTERN.test(normalized) ? normalized : null;
};

const isValidPassword = (password) => (
  typeof password === "string"
  && password.length >= PASSWORD_MIN_LENGTH
  && password.length <= PASSWORD_MAX_LENGTH
);

const askConfirmation = async (prompt, input = process.stdin, output = process.stdout) => {
  const rl = readline.createInterface({ input, output });
  try {
    return await rl.question(prompt);
  } finally {
    rl.close();
  }
};

const runPasswordReset = async ({
  emailInput,
  env = process.env,
  UserModel = User,
  hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS),
  connect = (uri) => mongoose.connect(uri),
  disconnect = () => mongoose.disconnect(),
  promptHidden = readHiddenInput,
  promptConfirmation = askConfirmation,
} = {}) => {
  if (String(env.NODE_ENV || "").trim().toLowerCase() === "production") {
    throw new Error("This local account reset command is disabled when NODE_ENV=production.");
  }
  const email = normalizeEmail(emailInput);
  if (!email) throw new Error("Usage: npm run admin:reset-password -- <existing-account-email>");
  if (typeof env.MONGODB_URI !== "string" || !env.MONGODB_URI.trim()) {
    throw new Error("MONGODB_URI is required in the project .env file or environment.");
  }

  let newPassword = await promptHidden("Enter the new password (hidden): ");
  let confirmation = await promptHidden("Re-enter the new password (hidden): ");
  if (!isValidPassword(newPassword)) {
    newPassword = "";
    confirmation = "";
    throw new Error("Password must contain between 12 and 128 characters.");
  }
  if (newPassword !== confirmation) {
    newPassword = "";
    confirmation = "";
    throw new Error("The new password entries do not match.");
  }
  confirmation = "";

  const answer = await promptConfirmation(
    `This updates only the password for ${email}. Type RESET to continue: `,
  );
  if (answer !== "RESET") {
    newPassword = "";
    return { result: "cancelled" };
  }

  let connected = false;
  try {
    await connect(env.MONGODB_URI);
    connected = true;
    const account = await UserModel.findOne({ email }).select("_id email");
    if (!account) throw new Error("No existing account matches that email.");

    const passwordHash = await hashPassword(newPassword, BCRYPT_ROUNDS);
    const updateResult = await UserModel.updateOne(
      { _id: account._id },
      { $set: { passwordHash } },
      { runValidators: true, timestamps: false },
    );
    if (updateResult.matchedCount !== 1) {
      throw new Error("The account was not updated. No password reset was confirmed.");
    }
    return { result: "password-updated", email };
  } catch (error) {
    if (error.message === "No existing account matches that email."
        || error.message === "The account was not updated. No password reset was confirmed.") {
      throw error;
    }
    throw new Error("Database operation failed. No credentials or database details were displayed.");
  } finally {
    newPassword = "";
    if (connected) {
      try {
        await disconnect();
      } catch {
        throw new Error("Database connection cleanup failed after the reset operation.");
      }
    }
  }
};

module.exports = {
  BCRYPT_ROUNDS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isValidPassword,
  normalizeEmail,
  runPasswordReset,
};

if (require.main === module) {
  runPasswordReset({ emailInput: process.argv[2] })
    .then(({ result, email }) => {
      if (result === "cancelled") {
        console.log("Cancelled. No changes were made.");
      } else {
        console.log(`Password updated for ${email}. Role and account status were not changed.`);
      }
    })
    .catch((error) => {
      console.error(`Password reset failed: ${error.message}`);
      process.exitCode = 1;
    });
}
