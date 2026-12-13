const mongoose = require('mongoose');
const config = require('../../config/realtime.json');

const roadMessageSchema = new mongoose.Schema({
  roomId: { type: String, enum: config.rooms.map((room) => room.id), required: true },
  author: { type: String, required: true, minlength: config.nameMin, maxlength: config.nameMax },
  roadName: { type: String, required: true, minlength: config.roadMin, maxlength: config.roadMax },
  text: { type: String, required: true, minlength: config.textMin, maxlength: config.textMax },
  level: { type: String, enum: ['low', 'medium', 'high'], required: true },
  delayMin: { type: Number, min: 0, max: config.delayMax, required: true },
}, { timestamps: true });

roadMessageSchema.index({ roomId: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('RoadMessage', roadMessageSchema);
