module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable('PendingRegistrations', {
        email: { type: Sequelize.STRING, primaryKey: true, allowNull: false },
        passwordHash: { type: Sequelize.STRING, allowNull: false },
        tokenHash: { type: Sequelize.STRING(64), allowNull: false, unique: true },
        expiresAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });
      await queryInterface.addIndex('PendingRegistrations', ['expiresAt'], { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('PendingRegistrations');
  },
};