const { rateLimit } = require("express-rate-limit");

const createLimiter = (limit) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: "Too many password recovery attempts. Try again later.",
});

module.exports = {
  forgotPasswordRateLimiter: createLimiter(5),
  resetPasswordRateLimiter: createLimiter(10),
};
