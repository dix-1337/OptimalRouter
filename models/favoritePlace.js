const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class FavoritePlace extends Model {}

  FavoritePlace.init({
    userId: {
      type: DataTypes.INTEGER, allowNull: false,
      references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
    },
    name: { type: DataTypes.STRING(100), allowNull: false },
    point: { type: DataTypes.JSONB, allowNull: false },
  }, {
    sequelize, modelName: 'FavoritePlace', indexes: [{ fields: ['userId', 'createdAt'] }],
  });
  return FavoritePlace;
};
