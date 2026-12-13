const mongoose = require('mongoose');

const trafficReadingSchema = new mongoose.Schema({
  level: {
    type: String,
    enum: ['low', 'medium', 'high'],
    required: true,
  },
  delayMin: {
    type: Number,
    min: 0,
    required: true,
  },
  recordedAt: {
    type: Date,
    default: Date.now,
  },
});

const currentTrafficSchema = new mongoose.Schema(
  {
    level: {
      type: String,
      enum: ['low', 'medium', 'high'],
      required: true,
    },
    delayMin: {
      type: Number,
      min: 0,
      required: true,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const trafficSegmentSchema = new mongoose.Schema(
  {
    roadName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    currentTraffic: {
      type: currentTrafficSchema,
      required: true,
    },
    readings: {
      type: [trafficReadingSchema],
      default: [],
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('TrafficSegment', trafficSegmentSchema);
