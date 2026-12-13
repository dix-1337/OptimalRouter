module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('SavedTrips', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      userId: {
        type: Sequelize.INTEGER, allowNull: false,
        references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
      },
      name: { type: Sequelize.STRING(100), allowNull: false },
      origin: { type: Sequelize.JSONB, allowNull: false },
      destination: { type: Sequelize.JSONB, allowNull: false },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('SavedTrips', ['userId', 'createdAt']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('SavedTrips');
  },
};
