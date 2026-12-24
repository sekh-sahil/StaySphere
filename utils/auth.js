const User = require("../Models/user");

const ROLE_PERMISSIONS = Object.freeze({
  SUPER_ADMIN: new Set(["dashboard.view", "users.view", "users.manage", "roles.manage", "properties.manage", "homes.viewOwn", "bookings.manage", "audit.view"]),
  ADMIN: new Set(["dashboard.view", "users.view", "users.manage", "properties.manage", "homes.viewOwn", "bookings.manage", "audit.view"]),
  HOST: new Set(["homes.viewOwn"]),
  USER: new Set([]),
});

const requireAuth = (req, res, next) => {
  if (!req.session.user) {
    req.session.flashMessage = "Log in to continue.";
    return res.redirect("/login");
  }
  return next();
};

const can = (role, permission) => Boolean(role && ROLE_PERMISSIONS[role]?.has(permission));

const requirePermission = (permission) => async (req, res, next) => {
  try {
    if (!req.session.user) {
      req.session.flashMessage = "Log in to continue.";
      return res.redirect("/login");
    }
    const user = await User.findById(req.session.user.id).select("role accountStatus").lean();
    if (!user) {
      delete req.session.user;
      req.session.ownerKey = `session:${require("crypto").randomUUID()}`;
      req.session.flashMessage = "Your account could not be found.";
      return res.redirect("/login");
    }
    if (user.accountStatus === "BLOCKED") {
      req.session.destroy(() => {});
      if (req.accepts(["html", "json"]) === "json") {
        return res.status(403).json({ error: "This account is blocked." });
      }
      return res.status(403).send("This account is blocked.");
    }
    if (!can(user.role || "USER", permission)) {
      req.session.flashMessage = "You do not have permission to access that area.";
      return res.redirect(403, "/");
    }
    req.user = { id: user._id.toString(), role: user.role || "USER", accountStatus: user.accountStatus || "ACTIVE" };
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = { ROLE_PERMISSIONS, can, requireAuth, requirePermission };
