const mongoose = require("mongoose");

const homeSchema = mongoose.Schema({
   houseName: {
     type: String,
     required: true
    },
   price: {
    type : Number,
    required: true
  },
   location: {
    type : String,
    required: true
  },
   rating: {
    type: Number,
    min: 0,
    max: 5,
   },
   photoUrl: {
    type : String,
    required: true
  },
   description: {
    type : String,
    required: true
  },
  category: {
    type: String,
    trim: true,
    default: "Home",
    maxlength: 60,
  },
  maxGuests: {
    type: Number,
    min: 1,
    default: 2,
  },
  amenities: {
    type: [String],
    default: [],
    validate: {
      validator: (amenities) => amenities.length <= 30,
      message: "A property can have no more than 30 amenities.",
    },
  },
  address: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  bedrooms: {
    type: Number,
    min: 0,
    max: 100,
  },
  bathrooms: {
    type: Number,
    min: 0,
    max: 100,
  },
  houseRules: {
    type: String,
    maxlength: 3000,
  },
  checkInInfo: {
    type: String,
    maxlength: 160,
  },
  checkOutInfo: {
    type: String,
    maxlength: 160,
  },
  photos: {
    type: [String],
    default: [],
  },
  cloudinaryAssets: {
    type: [{
      _id: false,
      url: { type: String, required: true },
      publicId: { type: String, required: true },
    }],
    default: [],
  },
  createdAt: {
    type: Date,
    immutable: true,
  },
  updatedAt: {
    type: Date,
  },
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    index: true,
  },
  listingStatus: {
    type: String,
    enum: ["DRAFT", "PUBLISHED", "UNPUBLISHED"],
    default: "PUBLISHED",
    index: true,
  },
});

module.exports = mongoose.model("Home", homeSchema);