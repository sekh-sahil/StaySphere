const test = require("node:test");
const assert = require("node:assert/strict");
const {
  BCRYPT_ROUNDS,
  isValidPassword,
  normalizeEmail,
  runPasswordReset,
} = require("../scripts/reset-account-password");

const baseOptions = (overrides = {}) => ({
  emailInput: "  owner@example.com ",
  env: { NODE_ENV: "development", MONGODB_URI: "mongodb://test-only" },
  promptHidden: async () => "A-secure-test-password",
  promptConfirmation: async () => "RESET",
  connect: async () => {},
  disconnect: async () => {},
  hashPassword: async (password) => `test-hash:${password}`,
  UserModel: {
    findOne: () => ({ select: async () => ({ _id: "test-user", email: "owner@example.com" }) }),
    updateOne: async () => ({ matchedCount: 1 }),
  },
  ...overrides,
});

test("normalizes valid account emails and rejects invalid ones", () => {
  assert.equal(normalizeEmail(" Owner@Example.com "), "owner@example.com");
  assert.equal(normalizeEmail("invalid"), null);
});

test("new password validation accepts only 12 through 128 characters", () => {
  assert.equal(isValidPassword("a".repeat(11)), false);
  assert.equal(isValidPassword("a".repeat(12)), true);
  assert.equal(isValidPassword("a".repeat(128)), true);
  assert.equal(isValidPassword("a".repeat(129)), false);
});

test("production environment is refused before prompts or database connection", async () => {
  let promptCount = 0;
  let connectCount = 0;
  await assert.rejects(runPasswordReset(baseOptions({
    env: { NODE_ENV: "production", MONGODB_URI: "mongodb://do-not-connect" },
    promptHidden: async () => { promptCount += 1; return "A-secure-test-password"; },
    connect: async () => { connectCount += 1; },
  })), /disabled when NODE_ENV=production/);
  assert.equal(promptCount, 0);
  assert.equal(connectCount, 0);
});

test("wrong explicit confirmation makes no database connection", async () => {
  let connectCount = 0;
  const result = await runPasswordReset(baseOptions({
    promptConfirmation: async () => "no",
    connect: async () => { connectCount += 1; },
  }));
  assert.deepEqual(result, { result: "cancelled" });
  assert.equal(connectCount, 0);
});

test("invalid or mismatched passwords are rejected before database access", async () => {
  let connectCount = 0;
  await assert.rejects(runPasswordReset(baseOptions({
    promptHidden: async () => "short",
    connect: async () => { connectCount += 1; },
  })), /12 and 128 characters/);
  let promptCount = 0;
  await assert.rejects(runPasswordReset(baseOptions({
    promptHidden: async () => {
      promptCount += 1;
      return promptCount === 1 ? "A-secure-test-password" : "A-different-test-password";
    },
    connect: async () => { connectCount += 1; },
  })), /do not match/);
  assert.equal(connectCount, 0);
});

test("successful reset changes only passwordHash and disables timestamp updates", async () => {
  let update;
  let queried;
  let disconnectCount = 0;
  const record = {
    _id: "test-user",
    role: "USER",
    accountStatus: "ACTIVE",
    fullName: "Existing Account",
    email: "owner@example.com",
  };
  const result = await runPasswordReset(baseOptions({
    UserModel: {
      findOne: (filter) => {
        queried = filter;
        return { select: async (fields) => {
          assert.equal(fields, "_id email");
          return { _id: record._id, email: record.email };
        } };
      },
      updateOne: async (filter, changes, options) => {
        update = { filter, changes, options };
        Object.assign(record, changes.$set);
        return { matchedCount: 1 };
      },
    },
    hashPassword: async (password, rounds) => {
      assert.equal(password, "A-secure-test-password");
      assert.equal(rounds, BCRYPT_ROUNDS);
      return "bcrypt-test-hash";
    },
    disconnect: async () => { disconnectCount += 1; },
  }));
  assert.deepEqual(result, { result: "password-updated", email: "owner@example.com" });
  assert.deepEqual(queried, { email: "owner@example.com" });
  assert.deepEqual(update.filter, { _id: "test-user" });
  assert.deepEqual(update.changes, { $set: { passwordHash: "bcrypt-test-hash" } });
  assert.deepEqual(update.options, { runValidators: true, timestamps: false });
  assert.equal(record.passwordHash, "bcrypt-test-hash");
  assert.equal(record.role, "USER");
  assert.equal(record.accountStatus, "ACTIVE");
  assert.equal(record.fullName, "Existing Account");
  assert.equal(disconnectCount, 1);
});

test("missing account is refused without attempting an update", async () => {
  let updateCount = 0;
  await assert.rejects(runPasswordReset(baseOptions({
    UserModel: {
      findOne: () => ({ select: async () => null }),
      updateOne: async () => { updateCount += 1; return { matchedCount: 1 }; },
    },
  })), /No existing account matches/);
  assert.equal(updateCount, 0);
});

test("database failure is sanitized instead of exposing connection details", async () => {
  await assert.rejects(runPasswordReset(baseOptions({
    connect: async () => { throw new Error("mongodb://private-connection-details"); },
  })), (error) => {
    assert.match(error.message, /Database operation failed/);
    assert.doesNotMatch(error.message, /private-connection-details/);
    return true;
  });
});
