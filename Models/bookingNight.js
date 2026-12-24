const mongoose = require("mongoose");

const bookingNightSchema = new mongoose.Schema({
  homeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Home",
    required: true,
  },
  date: {
    type: Date,
    required: true,
  },
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    required: true,
  },
});

bookingNightSchema.index({ homeId: 1, date: 1 }, { unique: true });
bookingNightSchema.index({ date: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model("BookingNight", bookingNightSchema);
