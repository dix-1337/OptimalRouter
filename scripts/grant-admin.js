require('dotenv').config();

const email = process.argv[2]?.trim().toLowerCase();

async function grantAdmin() {
  if (!email || process.argv.length !== 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Укажите один адрес почты зарегистрированного пользователя.');
  }

  const { User, UserBan, sequelize } = require('../models');
  try {
    await sequelize.transaction(async (transaction) => {
      const user = await User.findOne({ where: { email }, transaction, lock: transaction.LOCK.UPDATE });
      if (!user) throw new Error('Сначала зарегистрируйте этот аккаунт на сайте.');
      if (await UserBan.findByPk(user.id, { transaction })) throw new Error('Сначала разблокируйте аккаунт.');
      await user.update({ role: 'admin' }, { transaction });
    });
    console.log('Роль администратора назначена.');
  } finally {
    await sequelize.close();
  }
}

grantAdmin().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
