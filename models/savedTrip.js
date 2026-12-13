const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class SavedTrip extends Model {}

  SavedTrip.init({
    userId: {
      type: DataTypes.INTEGER, allowNull: false,
      references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
    },
    name: { type: DataTypes.STRING(100), allowNull: false },
    origin: { type: DataTypes.JSONB, allowNull: false },
    destination: { type: DataTypes.JSONB, allowNull: false },
  }, {
    sequelize, modelName: 'SavedTrip', indexes: [{ fields: ['userId', 'createdAt'] }],
  });
  return SavedTrip;
};
