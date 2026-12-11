const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const passwordReset = require('./plugins/passwordReset');

const collectorSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Please add collector/company name'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'Please add an email'],
    unique: true,
    lowercase: true,
    match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please add a valid email']
  },
  password: {
    type: String,
    required: [true, 'Please add a password'],
    minlength: 6,
    select: false
  },
  phone: {
    type: String,
    required: [true, 'Please add a phone number'],
    trim: true
  },
  address: {
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: String,
    zipCode: String
  },
  location: {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point'
    },
    coordinates: {
      type: [Number],
      required: true // [longitude, latitude]
    }
  },
  operatingHours: {
    monday: { open: String, close: String },
    tuesday: { open: String, close: String },
    wednesday: { open: String, close: String },
    thursday: { open: String, close: String },
    friday: { open: String, close: String },
    saturday: { open: String, close: String },
    sunday: { open: String, close: String }
  },
  acceptedWasteTypes: [{
    type: String,
    enum: ['E-waste', 'Plastic', 'Polythene', 'Glass', 'Paper', 'Metal', 'Organic'],
    required: true
  }],
  profileImage: {
    type: String,
    default: null
  },
  description: {
    type: String,
    trim: true
  },
  totalWasteCollected: {
    type: Number,
    default: 0
  },
  totalTransactions: {
    type: Number,
    default: 0
  },
  role: {
    type: String,
    enum: ['collector'],
    default: 'collector'
  },
  // Set when an admin deletes the account; personal data is removed at the same time
  deletedAt: {
    type: Date,
    default: null
  },
  isActive: {
    type: Boolean,
    default: true
  },
  // Self-registered collectors start unverified; admin-created ones are verified
  // on creation. Value-moving routes require it (middleware/auth requireVerified).
  isVerified: {
    type: Boolean,
    default: false
  },
  verifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin'
  },
  averageRating: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 },
  // Metrics-derived score, separate from the user-submitted star rating above.
  // Recomputed by utils/collectorPerformance.js — see that file for the formula.
  performance: {
    score: { type: Number, default: null },              // 0-100; null = not enough activity yet
    collectionsLast30Days: { type: Number, default: 0 },
    completionRate: { type: Number, default: null },     // 0-100
    avgResponseHours: { type: Number, default: null },
    computedAt: { type: Date, default: null }
  }
}, {
  timestamps: true
});

// Create geospatial index
collectorSchema.index({ location: '2dsphere' });

collectorSchema.plugin(passwordReset);

// Hash password before saving
collectorSchema.pre('save', async function(next) {
  if (!this.isModified('password')) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Match password
collectorSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('Collector', collectorSchema);
