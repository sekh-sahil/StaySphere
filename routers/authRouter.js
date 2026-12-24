const express = require("express");
const authController = require("../controller/authController");
const { requireAuth } = require("../utils/auth");
const loginRateLimiter = require("../utils/authRateLimiter");
const { forgotPasswordRateLimiter, resetPasswordRateLimiter } = require("../utils/passwordResetRateLimiters");
const authRouter = express.Router();

authRouter.get("/register", authController.getRegister);
authRouter.post("/register", authController.postRegister);
authRouter.get("/login", authController.getLogin);
authRouter.post("/login", loginRateLimiter, authController.postLogin);
authRouter.get("/forgot-password", authController.getForgotPassword);
authRouter.post("/forgot-password", forgotPasswordRateLimiter, authController.postForgotPassword);
authRouter.get("/reset-password", authController.getResetPassword);
authRouter.post("/reset-password", resetPasswordRateLimiter, authController.postResetPassword);
authRouter.post("/logout", authController.postLogout);
authRouter.get("/profile", requireAuth, authController.getProfile);
authRouter.post("/profile", requireAuth, authController.postUpdateProfile);

module.exports = authRouter;
