const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema({
  homeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Home",
    required: true,
    index: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  ownerKey: {
    type: String,
    required: true,
    index: true,
  },
  homeSnapshot: {
    houseName: { type: String, required: true },
    location: { type: String, required: true },
    photoUrl: { type: String, required: true },
  },
  checkIn: { type: Date, required: true },
  checkOut: { type: Date, required: true },
  guests: { type: Number, required: true, min: 1 },
  nights: { type: Number, required: true, min: 1 },
  totalPrice: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ["confirmed", "cancelled"],
    default: "confirmed",
  },
  paymentStatus: {
    type: String,
    enum: ["demo"],
    default: "demo",
  },
}, { timestamps: true });

bookingSchema.index({ homeId: 1, checkIn: 1, checkOut: 1, status: 1 });
bookingSchema.index({ ownerKey: 1, createdAt: -1 });

module.exports = mongoose.model("Booking", bookingSchema);
