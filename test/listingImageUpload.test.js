const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const listingImageUpload = require("../utils/listingImageUpload");

const startTestServer = async (handler) => {
  const app = express();
  app.post("/upload", listingImageUpload("/upload"), (req, res) => {
    if (req.body._csrf !== "expected-token") {
      return res.status(403).json({ error: "Invalid CSRF token." });
    }
    if (req.listingImageUploadError) {
      return res.status(400).json({ error: req.listingImageUploadError.message });
    }
    return handler(req, res);
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/upload`,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    }),
  };
};

const createForm = (csrfToken, fileBytes, contentType = "image/png") => {
  const form = new FormData();
  form.append("_csrf", csrfToken);
  if (fileBytes) form.append("coverImage", new Blob([fileBytes], { type: contentType }), "cover");
  return form;
};

test("multipart listing images are parsed before CSRF verification", async (t) => {
  const server = await startTestServer((req, res) => {
    res.status(200).json({
      token: req.body._csrf,
      fileCount: (req.files.coverImage || []).length,
    });
  });
  t.after(() => server.close());
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const response = await fetch(server.url, { method: "POST", body: createForm("expected-token", png) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { token: "expected-token", fileCount: 1 });
});

test("multipart listing uploads reject mismatched image bytes and invalid CSRF tokens", async (t) => {
  const server = await startTestServer((_req, res) => res.sendStatus(200));
  t.after(() => server.close());
  const invalidImage = await fetch(server.url, {
    method: "POST",
    body: createForm("expected-token", Buffer.from("not an image")),
  });
  assert.equal(invalidImage.status, 400);

  const invalidCsrf = await fetch(server.url, {
    method: "POST",
    body: createForm("wrong-token", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  });
  assert.equal(invalidCsrf.status, 403);
});
