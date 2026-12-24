const mongoose = require("mongoose");

const favouriteSchema = mongoose.Schema({
  houseId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Home",
  },
  ownerKey: {
    type: String,
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
}, { timestamps: true });

favouriteSchema.index({ ownerKey: 1, houseId: 1 }, { unique: true });

// Keep existing global favourites intact; visitor-owned records use their own collection.
module.exports = mongoose.model("Favourite", favouriteSchema, "visitorfavourites");
