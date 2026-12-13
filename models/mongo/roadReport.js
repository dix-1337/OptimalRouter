const mongoose = require('mongoose');
const config = require('../../config/roadReports.json');

const schema = new mongoose.Schema({
  userId: { type: Number, required: true },
  category: { type: String, enum: Object.keys(config.categories), required: true },
  note: { type: String, trim: true, maxlength: config.maxNote, default: '' },
  point: {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

schema.index({ 'point.lat': 1, 'point.lng': 1 });

module.exports = mongoose.model('RoadReport', schema);
