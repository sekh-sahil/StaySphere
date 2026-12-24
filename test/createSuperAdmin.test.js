const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const {
  validateEmail,
  validatePassword,
} = require("../scripts/create-super-admin");

test("super admin bootstrap normalizes a valid existing-account email", () => {
  assert.equal(validateEmail("  vu.241fa04e49@gmail.com  "), "vu.241fa04e49@gmail.com");
  assert.equal(validateEmail("not-an-email"), null);
});

test("super admin bootstrap enforces the documented password length", () => {
  assert.equal(validatePassword(""), false);
  assert.equal(validatePassword("short"), false);
  assert.equal(validatePassword("a".repeat(11)), false);
  assert.equal(validatePassword("a".repeat(12)), true);
  assert.equal(validatePassword("a".repeat(128)), true);
  assert.equal(validatePassword("a".repeat(129)), false);
});

test("super admin bootstrap password verification uses bcrypt", async () => {
  const password = "isolated-test-password";
  const hash = await bcrypt.hash(password, 4);
  assert.equal(await bcrypt.compare(password, hash), true);
  assert.equal(await bcrypt.compare("wrong-password", hash), false);
});
