const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const User = require("../Models/user");
const Favourite = require("../Models/favourites");
const Booking = require("../Models/booking");
const { parseProfileInput } = require("../utils/profileRules");
const passwordReset = require("../utils/passwordReset");
const passwordResetMailer = require("../utils/passwordResetMailer");

const setUserSession = async (req, user) => {
  const userId = user._id.toString();
  const userKey = `user:${userId}`;
  const visitorKey = req.session.ownerKey;
  if (visitorKey && visitorKey !== userKey) {
    const savedHomes = await Favourite.find({ ownerKey: visitorKey }).select("houseId").lean();
    for (const favourite of savedHomes) {
      await Favourite.updateOne(
        { ownerKey: userKey, houseId: favourite.houseId },
        { $setOnInsert: { ownerKey: userKey, houseId: favourite.houseId, userId } },
        { upsert: true },
      );
    }
    await Favourite.deleteMany({ ownerKey: visitorKey });
    await Booking.updateMany(
      { ownerKey: visitorKey },
      { $set: { ownerKey: userKey, userId } },
    );
  }
  await new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.ownerKey = userKey;
      req.session.user = {
        id: userId,
        fullName: user.fullName,
        email: user.email,
        role: user.role || "USER",
        accountStatus: user.accountStatus || "ACTIVE",
      };
      req.session.csrfToken = crypto.randomBytes(24).toString("hex");
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
};

exports.getRegister = (req, res) => {
  res.render("auth/form", {
    pageTitle: "Create your account",
    currentPage: "account",
    formTitle: "Create an account",
    formDescription: "Join to save favourite stays, manage your listings, and plan trips.",
    action: "/register",
    submitLabel: "Create account",
    isRegister: true,
  });
};

exports.postRegister = async (req, res, next) => {
  const body = req.body || {};
  const fullName = String(body.fullName || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!fullName || fullName.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
    req.session.flashMessage = "Enter a name, valid email, and password between 8 and 128 characters.";
    return res.redirect("/register");
  }
  try {
    const user = await User.create({
      fullName,
      email,
      passwordHash: await bcrypt.hash(password, 12),
    });
    await setUserSession(req, user);
    req.session.flashMessage = "Your account is ready.";
    res.redirect("/");
  } catch (error) {
    if (error.code === 11000) {
      req.session.flashMessage = "An account with that email already exists. Please log in.";
      return res.redirect("/login");
    }
    next(error);
  }
};

exports.getLogin = (req, res) => {
  res.render("auth/form", {
    pageTitle: "Log in",
    currentPage: "account",
    formTitle: "Welcome back",
    formDescription: "Log in to continue to your stays and saved homes.",
    action: "/login",
    submitLabel: "Log in",
    isRegister: false,
  });
};

exports.getForgotPassword = (req, res) => {
  res.set("Cache-Control", "no-store");
  res.render("auth/forgot-password", {
    pageTitle: "Recover your password",
    currentPage: "account",
    submitted: false,
  });
};

exports.postForgotPassword = async (req, res, next) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    req.session.flashMessage = "If an account matches that email, a password reset link will be sent.";
    return res.redirect("/forgot-password");
  }

  try {
    passwordResetMailer.getMailerConfig();
    const user = await User.findOne({ email }).select("_id email");
    if (user) {
      const reset = passwordReset.createResetToken();
      await User.updateOne(
        { _id: user._id },
        { $set: {
          passwordResetTokenHash: reset.tokenHash,
          passwordResetExpiresAt: reset.expiresAt,
        } },
      );
      try {
        await passwordResetMailer.sendPasswordResetEmail({
          email: user.email,
          resetToken: reset.token,
        });
      } catch (error) {
        await User.updateOne(
          { _id: user._id, passwordResetTokenHash: reset.tokenHash },
          { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } },
        );
        console.error("Password reset email delivery failed.", {
          code: typeof error.code === "string" ? error.code : "MAIL_ERROR",
        });
        req.session.flashMessage = "If an account matches that email, a password reset link will be sent.";
        return res.redirect("/forgot-password");
      }
    }
    req.session.flashMessage = "If an account matches that email, a password reset link will be sent.";
    return res.redirect("/forgot-password");
  } catch (error) {
    return next(error);
  }
};

exports.getResetPassword = async (req, res, next) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  try {
    const tokenHash = passwordReset.hashResetToken(token);
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
    }).select("_id +passwordResetTokenHash +passwordResetExpiresAt");
    const valid = user && passwordReset.isResetTokenValid({
      token,
      storedHash: user.passwordResetTokenHash,
      expiresAt: user.passwordResetExpiresAt,
    });
    return res.render("auth/reset-password", {
      pageTitle: "Choose a new password",
      currentPage: "account",
      token: valid ? token : "",
      tokenValid: Boolean(valid),
    });
  } catch (error) {
    return next(error);
  }
};

exports.postResetPassword = async (req, res, next) => {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const confirmPassword = typeof req.body?.confirmPassword === "string" ? req.body.confirmPassword : "";
  if (!passwordReset.isPasswordValid(password) || password !== confirmPassword) {
    req.session.flashMessage = password !== confirmPassword
      ? "The passwords do not match."
      : "Choose a password between 8 and 128 characters.";
    return res.redirect(`/reset-password?token=${encodeURIComponent(token)}`);
  }
  try {
    const consumed = await passwordReset.consumeResetToken({ User, token, password });
    if (!consumed) {
      req.session.flashMessage = "That reset link is invalid, expired, or already used. Request a new one.";
      return res.redirect("/forgot-password");
    }
    req.session.flashMessage = "Your password was reset. Log in with your new password.";
    return res.redirect("/login");
  } catch (error) {
    return next(error);
  }
};

exports.getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.session.user.id)
      .select("fullName email")
      .lean();
    if (!user) {
      delete req.session.user;
      req.session.ownerKey = `session:${crypto.randomUUID()}`;
      req.session.flashMessage = "Your account could not be found. Please log in again.";
      return res.redirect("/login");
    }
    res.render("auth/profile", {
      user,
      pageTitle: "Your profile",
      currentPage: "profile",
    });
  } catch (error) {
    next(error);
  }
};

exports.postUpdateProfile = async (req, res, next) => {
  const profile = parseProfileInput(req.body);
  if (!profile) {
    req.session.flashMessage = "Enter a name of at most 80 characters and a valid email address.";
    return res.redirect("/profile");
  }
  try {
    const user = await User.findByIdAndUpdate(
      req.session.user.id,
      { $set: profile },
      { returnDocument: "after", runValidators: true },
    ).select("fullName email");
    if (!user) {
      delete req.session.user;
      req.session.ownerKey = `session:${crypto.randomUUID()}`;
      req.session.flashMessage = "Your account could not be found. Please log in again.";
      return res.redirect("/login");
    }
    req.session.user.fullName = user.fullName;
    req.session.user.email = user.email;
    req.session.flashMessage = "Your profile was updated.";
    res.redirect("/profile");
  } catch (error) {
    if (error.code === 11000) {
      req.session.flashMessage = "That email address is already associated with an account.";
      return res.redirect("/profile");
    }
    next(error);
  }
};

exports.postLogin = async (req, res, next) => {
  const body = req.body || {};
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  try {
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      req.session.flashMessage = "Email or password is incorrect.";
      return res.redirect("/login");
    }
    if (user.accountStatus === "BLOCKED") {
      req.session.flashMessage = "This account is blocked.";
      return res.redirect("/login");
    }
    await setUserSession(req, user);
    req.session.flashMessage = "You are logged in.";
    res.redirect("/");
  } catch (error) {
    next(error);
  }
};

exports.postLogout = (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("stay.session", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    res.redirect("/");
  });
};
