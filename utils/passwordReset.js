const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const TOKEN_BYTES = 32;
const TOKEN_TTL_MS = 30 * 60 * 1000;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const createResetToken = (now = Date.now()) => {
  const token = crypto.randomBytes(TOKEN_BYTES).toString("base64url");
  return {
    token,
    tokenHash: hashResetToken(token),
    expiresAt: new Date(now + TOKEN_TTL_MS),
  };
};

const hashResetToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const isResetTokenValid = ({ token, storedHash, expiresAt, now = Date.now() }) => {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return false;
  if (typeof storedHash !== "string" || !/^[a-f0-9]{64}$/.test(storedHash)) return false;
  const expiryTime = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiryTime) || expiryTime <= now) return false;
  const candidateHash = Buffer.from(hashResetToken(token), "hex");
  const expectedHash = Buffer.from(storedHash, "hex");
  return candidateHash.length === expectedHash.length
    && crypto.timingSafeEqual(candidateHash, expectedHash);
};

const isPasswordValid = (password) => (
  typeof password === "string"
  && password.length >= PASSWORD_MIN_LENGTH
  && password.length <= PASSWORD_MAX_LENGTH
);

const consumeResetToken = async ({ User, token, password, now = new Date() }) => {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token) || !isPasswordValid(password)) {
    return false;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.findOneAndUpdate(
    {
      passwordResetTokenHash: hashResetToken(token),
      passwordResetExpiresAt: { $gt: now },
    },
    {
      $set: { passwordHash },
      $unset: {
        passwordResetTokenHash: 1,
        passwordResetExpiresAt: 1,
      },
    },
    { returnDocument: "after", runValidators: true },
  ).select("_id");
  return Boolean(user);
};

module.exports = {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  TOKEN_TTL_MS,
  consumeResetToken,
  createResetToken,
  hashResetToken,
  isPasswordValid,
  isResetTokenValid,
};
