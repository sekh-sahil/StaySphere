const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../Models/user");
const { can, ROLE_PERMISSIONS, requirePermission } = require("../utils/auth");

test("only Admin and Super Admin can manage properties; hosts retain read-only dashboard access", () => {
  assert.equal(can("SUPER_ADMIN", "roles.manage"), true);
  assert.equal(can("SUPER_ADMIN", "properties.manage"), true);
  assert.equal(can("ADMIN", "dashboard.view"), true);
  assert.equal(can("ADMIN", "properties.manage"), true);
  assert.equal(can("ADMIN", "roles.manage"), false);
  assert.equal(can("HOST", "properties.manage"), false);
  assert.equal(can("HOST", "homes.viewOwn"), true);
  assert.equal(can("HOST", "dashboard.view"), false);
  assert.equal(can("USER", "properties.manage"), false);
  assert.equal(can("USER", "homes.viewOwn"), false);
  assert.equal(can("BLOCKED", "dashboard.view"), false);
});

test("property management permission middleware allows both admin roles and denies Host/User", async () => {
  const originalFindById = User.findById;
  const outcomes = [];
  try {
    for (const role of ["SUPER_ADMIN", "ADMIN", "HOST", "USER"]) {
      User.findById = () => ({
        select() {
          return { lean: async () => ({ role, accountStatus: "ACTIVE", _id: "user-id" }) };
        },
      });
      const req = { session: { user: { id: "user-id" } } };
      let nextCalled = false;
      let responseStatus = 200;
      let redirectPath = null;
      const res = {
        status(status) { responseStatus = status; return this; },
        redirect(...args) {
          responseStatus = args.length > 1 ? args[0] : 302;
          redirectPath = args[args.length - 1];
          return this;
        },
      };
      await requirePermission("properties.manage")(req, res, () => { nextCalled = true; });
      outcomes.push({ role, nextCalled, responseStatus, redirectPath });
    }
  } finally {
    User.findById = originalFindById;
  }
  assert.deepEqual(outcomes, [
    { role: "SUPER_ADMIN", nextCalled: true, responseStatus: 200, redirectPath: null },
    { role: "ADMIN", nextCalled: true, responseStatus: 200, redirectPath: null },
    { role: "HOST", nextCalled: false, responseStatus: 403, redirectPath: "/" },
    { role: "USER", nextCalled: false, responseStatus: 403, redirectPath: "/" },
  ]);
});

test("role permission matrix is deny-by-default", () => {
  for (const role of ["SUPER_ADMIN", "ADMIN", "HOST", "USER"]) {
    assert.equal(ROLE_PERMISSIONS[role] instanceof Set, true);
  }
  assert.equal(ROLE_PERMISSIONS.USER.size, 0);
});
