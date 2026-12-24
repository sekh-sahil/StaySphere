const session = require("express-session");

class MongoSessionStore extends session.Store {
  constructor(mongoose, collectionName = "sessions") {
    super();
    this.mongoose = mongoose;
    this.collectionName = collectionName;
  }

  collection() {
    if (!this.mongoose.connection.db) {
      throw new Error("MongoDB must be connected before accessing the session store.");
    }
    return this.mongoose.connection.db.collection(this.collectionName);
  }

  get(sessionId, callback) {
    this.collection().findOne({ _id: sessionId, expires: { $gt: new Date() } })
      .then(record => callback(null, record ? record.session : null))
      .catch(callback);
  }

  set(sessionId, sessionData, callback) {
    const expires = sessionData.cookie && sessionData.cookie.expires
      ? new Date(sessionData.cookie.expires)
      : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    this.collection().updateOne(
      { _id: sessionId },
      { $set: { session: sessionData, expires } },
      { upsert: true },
    ).then(() => callback(null)).catch(callback);
  }

  touch(sessionId, sessionData, callback) {
    const expires = sessionData.cookie && sessionData.cookie.expires
      ? new Date(sessionData.cookie.expires)
      : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    this.collection().updateOne({ _id: sessionId }, { $set: { expires } })
      .then(() => callback(null))
      .catch(callback);
  }

  destroy(sessionId, callback) {
    this.collection().deleteOne({ _id: sessionId })
      .then(() => callback(null))
      .catch(callback);
  }
}

module.exports = MongoSessionStore;
