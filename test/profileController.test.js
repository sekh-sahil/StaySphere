const test = require("node:test");
const assert = require("node:assert/strict");
const authController = require("../controller/authController");
const User = require("../Models/user");

test("profile page reads only the authenticated user's public fields", async (t) => {
  const originalFindById = User.findById;
  t.after(() => { User.findById = originalFindById; });
  let rendered;
  User.findById = (userId) => {
    assert.equal(userId, "user-123");
    return {
      select: (fields) => {
        assert.equal(fields, "fullName email");
        return { lean: async () => ({ fullName: "Sam Rivera", email: "sam@example.com" }) };
      },
    };
  };
  const res = {
    render: (template, locals) => { rendered = { template, locals }; },
  };
  await authController.getProfile({ session: { user: { id: "user-123" } } }, res, assert.fail);
  assert.equal(rendered.template, "auth/profile");
  assert.equal(rendered.locals.user.fullName, "Sam Rivera");
});

test("profile updates target the authenticated user and refresh session details", async (t) => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  t.after(() => { User.findByIdAndUpdate = originalFindByIdAndUpdate; });
  const sessionUser = { id: "user-123", fullName: "Old Name", email: "old@example.com" };
  let update;
  let redirect;
  User.findByIdAndUpdate = (userId, changes, options) => {
    assert.equal(userId, "user-123");
    assert.deepEqual(options, { returnDocument: "after", runValidators: true });
    update = changes;
    return {
      select: async () => ({ _id: userId, fullName: "Sam Rivera", email: "sam@example.com" }),
    };
  };
  const req = {
    body: { fullName: " Sam Rivera ", email: " SAM@EXAMPLE.COM " },
    session: { user: sessionUser },
  };
  const res = { redirect: (url) => { redirect = url; } };
  await authController.postUpdateProfile(req, res, assert.fail);
  assert.deepEqual(update, { $set: { fullName: "Sam Rivera", email: "sam@example.com" } });
  assert.equal(sessionUser.fullName, "Sam Rivera");
  assert.equal(sessionUser.email, "sam@example.com");
  assert.equal(redirect, "/profile");
});
