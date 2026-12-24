const test = require("node:test");
const assert = require("node:assert/strict");
const nodemailer = require("nodemailer");
const {
  getMailerConfig,
  sendPasswordResetEmail,
} = require("../utils/passwordResetMailer");

const localEnv = {
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
  MAIL_FROM: "StaySphere <noreply@localhost>",
  APP_BASE_URL: "http://localhost:5000",
  NODE_ENV: "development",
};

test("recovery mail config accepts local SMTP and requires HTTPS in production", () => {
  assert.equal(getMailerConfig(localEnv).port, 1025);
  assert.throws(
    () => getMailerConfig({ ...localEnv, NODE_ENV: "production" }),
    /HTTPS in production/,
  );
  assert.throws(
    () => getMailerConfig({ ...localEnv, SMTP_USER: "local-user" }),
    /Set both SMTP_USER and SMTP_PASSWORD/,
  );
});

test("password reset email uses injected transport and one-time link without network access", async () => {
  let message;
  const resetToken = "A".repeat(43);
  await sendPasswordResetEmail({
    email: "existing@example.test",
    resetToken,
  }, {
    env: localEnv,
    transport: {
      sendMail: async (outgoing) => { message = outgoing; },
    },
  });
  assert.equal(message.to, "existing@example.test");
  assert.match(message.text, /http:\/\/localhost:5000\/reset-password\?token=/);
  assert.match(message.text, new RegExp(resetToken));
});

test("production SMTP requires STARTTLS except on the implicit-TLS port", async () => {
  const originalCreateTransport = nodemailer.createTransport;
  const options = [];
  nodemailer.createTransport = (transportOptions) => {
    options.push(transportOptions);
    return { sendMail: async () => {} };
  };

  const productionEnv = {
    ...localEnv,
    SMTP_HOST: "smtp.example.test",
    SMTP_USER: "test-user",
    SMTP_PASSWORD: "test-password",
    MAIL_FROM: "StaySphere <noreply@example.test>",
    APP_BASE_URL: "https://staysphere.example.test",
    NODE_ENV: "production",
  };

  try {
    await sendPasswordResetEmail({ email: "guest@example.test", resetToken: "token" }, {
      env: { ...productionEnv, SMTP_PORT: "587" },
    });
    await sendPasswordResetEmail({ email: "guest@example.test", resetToken: "token" }, {
      env: { ...productionEnv, SMTP_PORT: "465" },
    });
  } finally {
    nodemailer.createTransport = originalCreateTransport;
  }

  assert.equal(options[0].secure, false);
  assert.equal(options[0].requireTLS, true);
  assert.equal(options[1].secure, true);
  assert.equal(options[1].requireTLS, false);
});
