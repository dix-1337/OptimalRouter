module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable('FavoritePlaces', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        userId: {
          type: Sequelize.INTEGER, allowNull: false,
          references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
        },
        name: { type: Sequelize.STRING(100), allowNull: false },
        point: { type: Sequelize.JSONB, allowNull: false },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });
      await queryInterface.addIndex('FavoritePlaces', ['userId', 'createdAt'], { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('FavoritePlaces');
  },
};
