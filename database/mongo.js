const mongoose = require('mongoose');

async function connectMongo() {
  if (!process.env.MONGO_URI) {
    throw new Error('Переменная MONGO_URI не задана в .env');
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected');
}

module.exports = connectMongo;
