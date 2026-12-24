const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const {
  consumeResetToken,
  createResetToken,
  isResetTokenValid,
  TOKEN_TTL_MS,
} = require("../utils/passwordReset");

const NOW = new Date("2026-12-24T00:00:00.000Z");

const makeUserModel = (record) => ({
  findOneAndUpdate(query, update) {
    const matches = record.passwordResetTokenHash === query.passwordResetTokenHash
      && record.passwordResetExpiresAt > query.passwordResetExpiresAt.$gt;
    return {
      select: async () => {
        if (!matches) return null;
        Object.assign(record, update.$set);
        for (const key of Object.keys(update.$unset)) delete record[key];
        return { _id: record._id };
      },
    };
  },
});

test("valid reset token changes only password hash and can be consumed only once", async () => {
  const reset = createResetToken(NOW.getTime());
  const record = {
    _id: "existing-user",
    role: "USER",
    accountStatus: "ACTIVE",
    passwordHash: "old-hash",
    passwordResetTokenHash: reset.tokenHash,
    passwordResetExpiresAt: reset.expiresAt,
  };
  const User = makeUserModel(record);
  const firstUse = await consumeResetToken({
    User,
    token: reset.token,
    password: "A-new-strong-password",
    now: NOW,
  });
  const newPasswordHash = record.passwordHash;
  const secondUse = await consumeResetToken({
    User,
    token: reset.token,
    password: "Another-new-strong-password",
    now: NOW,
  });

  assert.equal(firstUse, true);
  assert.equal(await bcrypt.compare("A-new-strong-password", newPasswordHash), true);
  assert.equal(secondUse, false);
  assert.equal(record.role, "USER");
  assert.equal(record.accountStatus, "ACTIVE");
  assert.equal(Object.hasOwn(record, "passwordResetTokenHash"), false);
  assert.equal(Object.hasOwn(record, "passwordResetExpiresAt"), false);
});

test("expired reset tokens are rejected without changing account data", async () => {
  const reset = createResetToken(NOW.getTime() - TOKEN_TTL_MS - 1);
  const record = {
    _id: "existing-user",
    role: "USER",
    accountStatus: "ACTIVE",
    passwordHash: "unchanged",
    passwordResetTokenHash: reset.tokenHash,
    passwordResetExpiresAt: reset.expiresAt,
  };
  const result = await consumeResetToken({
    User: makeUserModel(record),
    token: reset.token,
    password: "A-new-strong-password",
    now: NOW,
  });
  assert.equal(result, false);
  assert.equal(record.passwordHash, "unchanged");
  assert.equal(record.passwordResetTokenHash, reset.tokenHash);
});

test("invalid reset tokens are rejected", async () => {
  const reset = createResetToken(NOW.getTime());
  assert.equal(isResetTokenValid({
    token: "not-a-reset-token",
    storedHash: reset.tokenHash,
    expiresAt: reset.expiresAt,
    now: NOW.getTime(),
  }), false);
  let updateAttempted = false;
  const result = await consumeResetToken({
    User: {
      findOneAndUpdate() {
        updateAttempted = true;
        return { select: async () => null };
      },
    },
    token: "invalid",
    password: "A-new-strong-password",
    now: NOW,
  });
  assert.equal(result, false);
  assert.equal(updateAttempted, false);
});

test("reset token validity checks expiry and token-hash matching", () => {
  const reset = createResetToken(NOW.getTime());
  assert.equal(isResetTokenValid({
    token: reset.token,
    storedHash: reset.tokenHash,
    expiresAt: reset.expiresAt,
    now: NOW.getTime(),
  }), true);
  assert.equal(isResetTokenValid({
    token: reset.token,
    storedHash: reset.tokenHash,
    expiresAt: reset.expiresAt,
    now: reset.expiresAt.getTime(),
  }), false);
});
