const express = require('express');
const controller = require('../controllers/authController');
const limitAuth = require('../middleware/authRateLimit');

const router = express.Router();

router.post('/register', limitAuth, controller.register);
router.post('/login', limitAuth, controller.login);

module.exports = router;