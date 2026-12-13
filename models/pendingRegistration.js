const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class PendingRegistration extends Model {}

  PendingRegistration.init({
    email: { type: DataTypes.STRING, primaryKey: true },
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
  }, {
    sequelize,
    modelName: 'PendingRegistration',
    timestamps: false,
    indexes: [{ fields: ['expiresAt'] }],
  });

  return PendingRegistration;
};