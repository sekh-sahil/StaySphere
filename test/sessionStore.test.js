const test = require("node:test");
const assert = require("node:assert/strict");
const MongoSessionStore = require("../utils/MongoSessionStore");

const callStore = (store, method, ...args) => new Promise((resolve, reject) => {
  store[method](...args, (error, value) => error ? reject(error) : resolve(value));
});

test("Mongo session store saves, retrieves, refreshes, and removes a session", async () => {
  let record = null;
  const collection = {
    findOne: async (query) => record && record._id === query._id && record.expires > query.expires.$gt ? record : null,
    updateOne: async (filter, update) => { record = { ...record, _id: filter._id, ...update.$set }; },
    deleteOne: async (filter) => { if (record && record._id === filter._id) record = null; },
  };
  const mongoose = { connection: { db: { collection: () => collection } } };
  const store = new MongoSessionStore(mongoose);
  const data = { ownerKey: "visitor-key", cookie: { expires: new Date(Date.now() + 60000) } };

  await callStore(store, "set", "session-id", data);
  assert.deepEqual(await callStore(store, "get", "session-id"), data);
  await callStore(store, "touch", "session-id", data);
  assert.deepEqual(await callStore(store, "get", "session-id"), data);
  await callStore(store, "destroy", "session-id");
  assert.equal(await callStore(store, "get", "session-id"), null);
});
