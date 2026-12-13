module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable('UserBans', {
        userId: {
          type: Sequelize.INTEGER, primaryKey: true, allowNull: false,
          references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
        },
        reason: { type: Sequelize.STRING(200), allowNull: false },
        createdAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });

      await queryInterface.createTable('AdminActions', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        action: { type: Sequelize.STRING(16), allowNull: false },
        actorEmail: { type: Sequelize.STRING, allowNull: false },
        targetEmail: { type: Sequelize.STRING, allowNull: false },
        reason: { type: Sequelize.STRING(200), allowNull: false },
        createdAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('AdminActions', { transaction });
      await queryInterface.dropTable('UserBans', { transaction });
    });
  },
};
