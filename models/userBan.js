const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class UserBan extends Model {}

  UserBan.init({
    userId: {
      type: DataTypes.INTEGER, primaryKey: true, allowNull: false,
      references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
    },
    reason: { type: DataTypes.STRING(200), allowNull: false },
  }, {
    sequelize, modelName: 'UserBan', updatedAt: false,
  });
  return UserBan;
};
