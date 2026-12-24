const nodemailer = require("nodemailer");

const getMailerConfig = (env = process.env) => {
  const host = String(env.SMTP_HOST || "").trim();
  const port = Number(env.SMTP_PORT);
  const from = String(env.MAIL_FROM || "").trim();
  const baseUrl = String(env.APP_BASE_URL || "").trim().replace(/\/+$/, "");
  const user = String(env.SMTP_USER || "").trim();
  const password = String(env.SMTP_PASSWORD || "");

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !from || !baseUrl) {
    throw new Error("Password recovery email is not configured. Set SMTP_HOST, SMTP_PORT, MAIL_FROM, and APP_BASE_URL.");
  }
  if (Boolean(user) !== Boolean(password)) {
    throw new Error("Set both SMTP_USER and SMTP_PASSWORD, or leave both empty for a local SMTP test sink.");
  }
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    throw new Error("APP_BASE_URL must be a valid HTTP(S) URL.");
  }
  if (!["http:", "https:"].includes(base.protocol)) {
    throw new Error("APP_BASE_URL must use HTTP or HTTPS.");
  }
  if (env.NODE_ENV === "production" && base.protocol !== "https:") {
    throw new Error("APP_BASE_URL must use HTTPS in production.");
  }
  return { host, port, from, baseUrl, user, password };
};

const sendPasswordResetEmail = async ({ email, resetToken }, { env = process.env, transport } = {}) => {
  const config = getMailerConfig(env);
  const resetUrl = new URL("/reset-password", config.baseUrl);
  resetUrl.searchParams.set("token", resetToken);
  const mailTransport = transport || nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: env.NODE_ENV === "production" && config.port !== 465,
    ...(config.user ? { auth: { user: config.user, pass: config.password } } : {}),
  });
  await mailTransport.sendMail({
    from: config.from,
    to: email,
    subject: "Reset your StaySphere password",
    text: `Use this one-time link to reset your StaySphere password. It expires in 30 minutes:\n\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this message.`,
  });
};

module.exports = { getMailerConfig, sendPasswordResetEmail };
