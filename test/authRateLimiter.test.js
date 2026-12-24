const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const loginRateLimiter = require("../utils/authRateLimiter");

test("login rate limiter blocks attempts after ten requests in its window", async (t) => {
  const app = express();
  app.post("/login", loginRateLimiter, (_req, res) => res.sendStatus(204));
  const server = app.listen(0);
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.once("listening", resolve));
  const address = server.address();
  const responses = [];

  for (let attempt = 0; attempt < 11; attempt += 1) {
    responses.push(await fetch(`http://127.0.0.1:${address.port}/login`, { method: "POST" }));
  }

  assert.equal(responses.slice(0, 10).every(response => response.status === 204), true);
  assert.equal(responses[10].status, 429);
  assert.match(responses[10].headers.get("ratelimit"), /r=0/);
  assert.match(await responses[10].text(), /Too many login attempts/);
});
