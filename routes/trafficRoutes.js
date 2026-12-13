const express = require('express');
const authMiddleware = require('../middleware/auth');
const controller = require('../controllers/trafficController');

const router = express.Router();

router.get('/', authMiddleware, controller.getAll);
router.get('/:id', authMiddleware, controller.getById);
router.post('/', authMiddleware, controller.create);
router.put('/:id', authMiddleware, controller.update);
router.delete('/:id', authMiddleware, controller.remove);
router.post('/:id/readings', authMiddleware, controller.addReading);
router.patch('/:id/readings/:readingId', authMiddleware, controller.updateReading);

module.exports = router;
