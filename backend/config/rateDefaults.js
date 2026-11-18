// Default reward rates per kg. Admins can override them from the portal's
// Configuration page (AppConfig keys points_per_kg / cash_per_kg); these are
// the fallbacks used until they do.
const DEFAULT_POINTS_PER_KG = { 'E-waste': 50, Plastic: 10, Polythene: 10, Glass: 5, Paper: 5, Metal: 20, Organic: 3 };
const DEFAULT_CASH_PER_KG = { 'E-waste': 25, Plastic: 5, Polythene: 5, Glass: 2, Paper: 2, Metal: 10, Organic: 1 };

module.exports = { DEFAULT_POINTS_PER_KG, DEFAULT_CASH_PER_KG };
