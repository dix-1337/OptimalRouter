const TrafficSegment = require('../models/trafficSegment');

const allowedLevels = new Set(['low', 'medium', 'high']);

function isValidId(value) {
  return /^[a-f\d]{24}$/i.test(value);
}

function normalizeReading(data) {
  if (!data || !allowedLevels.has(data.level)) {
    return null;
  }

  if (typeof data.delayMin !== 'number' || !Number.isFinite(data.delayMin) || data.delayMin < 0) {
    return null;
  }

  return {
    level: data.level,
    delayMin: data.delayMin,
    ...(data.recordedAt ? { recordedAt: data.recordedAt } : {}),
  };
}

function getSegmentData(body) {
  if (
    !body ||
    typeof body.roadName !== 'string' ||
    body.roadName.trim().length < 2 ||
    body.roadName.trim().length > 120
  ) {
    return null;
  }

  const currentTraffic = normalizeReading(body.currentTraffic);
  const readings = Array.isArray(body.readings)
    ? body.readings.map(normalizeReading)
    : null;

  if (!currentTraffic || !readings || readings.some((reading) => reading === null)) {
    return null;
  }

  const normalizedReadings = readings.length ? readings : [currentTraffic];

  return {
    roadName: body.roadName.trim(),
    currentTraffic: normalizedReadings[normalizedReadings.length - 1],
    readings: normalizedReadings,
  };
}

function handleError(error, res, next) {
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ error: 'Некорректные данные участка дороги' });
  }

  next(error);
}

async function getAll(req, res, next) {
  try {
    const segments = await TrafficSegment.find().sort({ createdAt: -1 });
    res.json(segments);
  } catch (error) {
    handleError(error, res, next);
  }
}

async function getById(req, res, next) {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Некорректный ID участка дороги' });
  }

  try {
    const segment = await TrafficSegment.findById(req.params.id);

    if (!segment) {
      return res.status(404).json({ error: 'Участок дороги не найден' });
    }

    res.json(segment);
  } catch (error) {
    handleError(error, res, next);
  }
}

async function create(req, res, next) {
  const data = getSegmentData(req.body);

  if (!data) {
    return res.status(400).json({
      error: 'Укажите roadName, currentTraffic и корректный массив readings',
    });
  }

  try {
    const segment = await TrafficSegment.create(data);
    res.status(201).json(segment);
  } catch (error) {
    handleError(error, res, next);
  }
}

async function update(req, res, next) {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Некорректный ID участка дороги' });
  }

  const data = getSegmentData(req.body);

  if (!data) {
    return res.status(400).json({
      error: 'Укажите roadName, currentTraffic и корректный массив readings',
    });
  }

  try {
    const segment = await TrafficSegment.findByIdAndUpdate(req.params.id, data, {
      new: true,
      runValidators: true,
    });

    if (!segment) {
      return res.status(404).json({ error: 'Участок дороги не найден' });
    }

    res.json(segment);
  } catch (error) {
    handleError(error, res, next);
  }
}

async function remove(req, res, next) {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Некорректный ID участка дороги' });
  }

  try {
    const segment = await TrafficSegment.findByIdAndDelete(req.params.id);

    if (!segment) {
      return res.status(404).json({ error: 'Участок дороги не найден' });
    }

    res.json(segment);
  } catch (error) {
    handleError(error, res, next);
  }
}

async function addReading(req, res, next) {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Некорректный ID участка дороги' });
  }

  const reading = normalizeReading(req.body);

  if (!reading) {
    return res.status(400).json({
      error: 'Укажите уровень low, medium или high и delayMin не меньше 0',
    });
  }

  try {
    const segment = await TrafficSegment.findById(req.params.id);

    if (!segment) {
      return res.status(404).json({ error: 'Участок дороги не найден' });
    }

    segment.readings.push(reading);
    segment.currentTraffic = reading;
    await segment.save();

    res.status(201).json(segment);
  } catch (error) {
    handleError(error, res, next);
  }
}

async function updateReading(req, res, next) {
  const { id, readingId } = req.params;

  if (!isValidId(id) || !isValidId(readingId)) {
    return res.status(400).json({ error: 'Некорректный ID участка или наблюдения' });
  }

  const body = req.body || {};
  const hasLevel = body.level !== undefined;
  const hasDelay = body.delayMin !== undefined;

  if (!hasLevel && !hasDelay) {
    return res.status(400).json({ error: 'Передайте level и/или delayMin для изменения' });
  }

  if (hasLevel && !allowedLevels.has(body.level)) {
    return res.status(400).json({ error: 'level должен быть low, medium или high' });
  }

  if (
    hasDelay &&
    (typeof body.delayMin !== 'number' || !Number.isFinite(body.delayMin) || body.delayMin < 0)
  ) {
    return res.status(400).json({ error: 'delayMin должен быть числом не меньше 0' });
  }

  try {
    const segment = await TrafficSegment.findById(id);

    if (!segment) {
      return res.status(404).json({ error: 'Участок дороги не найден' });
    }

    const reading = segment.readings.id(readingId);

    if (!reading) {
      return res.status(404).json({ error: 'Наблюдение не найдено' });
    }

    if (hasLevel) reading.level = body.level;
    if (hasDelay) reading.delayMin = body.delayMin;

    const latestReading = segment.readings[segment.readings.length - 1];

    if (latestReading && latestReading._id.equals(reading._id)) {
      segment.currentTraffic = {
        level: reading.level,
        delayMin: reading.delayMin,
        recordedAt: reading.recordedAt,
      };
    }

    await segment.save();
    res.json(segment);
  } catch (error) {
    handleError(error, res, next);
  }
}

module.exports = {
  getAll,
  getById,
  create,
  update,
  remove,
  addReading,
  updateReading,
};
