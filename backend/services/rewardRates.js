const AppConfig = require('../models/AppConfig');
const { DEFAULT_POINTS_PER_KG, DEFAULT_CASH_PER_KG } = require('../config/rateDefaults');

// Keeps only finite, non-negative numbers so a bad config value can't mint rewards
const cleanRates = (value) =>
  Object.fromEntries(
    Object.entries(value && typeof value === 'object' ? value : {})
      .filter(([, rate]) => Number.isFinite(Number(rate)) && Number(rate) >= 0)
      .map(([type, rate]) => [type, Number(rate)])
  );

/** Points and cash per kg for each waste type: the admin's configuration over the defaults. */
async function getRewardRates() {
  const docs = await AppConfig.find({ key: { $in: ['points_per_kg', 'cash_per_kg'] } }).lean();
  const byKey = Object.fromEntries(docs.map((d) => [d.key, d.value]));
  return {
    pointsPerKg: { ...DEFAULT_POINTS_PER_KG, ...cleanRates(byKey.points_per_kg) },
    cashPerKg: { ...DEFAULT_CASH_PER_KG, ...cleanRates(byKey.cash_per_kg) },
  };
}

module.exports = { getRewardRates };
