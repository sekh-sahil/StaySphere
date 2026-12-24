const test = require("node:test");
const assert = require("node:assert/strict");
const { parseProfileInput } = require("../utils/profileRules");

test("profile input trims names and normalizes email addresses", () => {
  assert.deepEqual(
    parseProfileInput({ fullName: "  Sam Rivera  ", email: " SAM@EXAMPLE.COM " }),
    { fullName: "Sam Rivera", email: "sam@example.com" },
  );
});

test("profile input rejects missing names and malformed email addresses", () => {
  assert.equal(parseProfileInput({ fullName: "   ", email: "sam@example.com" }), null);
  assert.equal(parseProfileInput({ fullName: "Sam", email: "not-an-email" }), null);
});
