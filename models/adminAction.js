const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class AdminAction extends Model {}

  AdminAction.init({
    action: { type: DataTypes.STRING(16), allowNull: false, validate: { isIn: [['ban', 'unban']] } },
    actorEmail: { type: DataTypes.STRING, allowNull: false },
    targetEmail: { type: DataTypes.STRING, allowNull: false },
    reason: { type: DataTypes.STRING(200), allowNull: false },
  }, {
    sequelize, modelName: 'AdminAction', updatedAt: false,
  });
  return AdminAction;
};
