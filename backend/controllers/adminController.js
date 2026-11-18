const User = require('../models/User');
const Collector = require('../models/Collector');

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const Vendor = require('../models/Vendor');
const Admin = require('../models/Admin');
const WasteTransaction = require('../models/WasteTransaction');
const Reward = require('../models/Reward');
const Challenge = require('../models/Challenge');
const Badge = require('../models/Badge');
const AppConfig = require('../models/AppConfig');
const CollectorPurchaseRequest = require('../models/CollectorPurchaseRequest');
const { generateToken } = require('../config/jwt');
const { sendWelcomeEmail } = require('../utils/email');
const { notifyStatusChange } = require('../services/accountNotifications');
const { DEFAULT_FAQ_ITEMS, DEFAULT_SUPPORT_CONTACT } = require('../config/contentDefaults');
const { DEFAULT_POINTS_PER_KG, DEFAULT_CASH_PER_KG } = require('../config/rateDefaults');
const { CONTENT_CONFIG_KEYS } = require('../config/adminPermissions');
const { can } = require('../services/adminAccess');
const { deleteAccount } = require('../services/accountDeletion');
const { listTransactions } = require('../services/adminTransactions');
const { normalizeEmail, emailInUse, passwordProblem } = require('../services/accountEmail');

// Fields an admin may change on a collector / vendor. Anything else in the body
// (password, role, deletedAt, ratings, totals, …) is ignored: findByIdAndUpdate
// would store a password unhashed, since it skips the model's save hook.
const COLLECTOR_EDITABLE = ['name', 'phone', 'address', 'location', 'operatingHours', 'acceptedWasteTypes', 'description', 'isActive', 'isVerified'];
const VENDOR_EDITABLE = ['name', 'phone', 'address', 'location', 'businessType', 'description', 'website', 'isActive', 'isVerified'];
const pick = (body, keys) => Object.fromEntries(keys.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));

// Edit routes only need '<x>.edit', but switching isActive through them also
// needs '<x>.deactivate'. Sends the 403 and returns true when the change is denied.
const denyStatusChange = async (req, res, existing, isActive, permission) => {
  if (isActive === undefined || Boolean(isActive) === existing.isActive) return false;
  if (await can(req, permission)) return false;
  res.status(403).json({
    success: false,
    message: "You don't have permission to deactivate or activate this account"
  });
  return true;
};

// Shared DELETE handler for users, collectors and vendors (see services/accountDeletion.js)
const deleteAccountHandler = (role, label) => async (req, res) => {
  try {
    const result = await deleteAccount({ role, id: req.params.id, reason: req.body?.reason });
    if (result.status === 404) {
      return res.status(404).json({ success: false, message: `${label} not found` });
    }
    res.status(200).json({
      success: true,
      message: `${label} deleted`,
      data: { name: result.name, email: result.email },
      emailSent: result.emailSent
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get admin dashboard overview
// @route   GET /api/admin/dashboard
// @access  Private (Admin)
exports.getDashboard = async (req, res) => {
  try {
    // Get counts
    const totalUsers = await User.countDocuments({ isActive: true });
    const totalCollectors = await Collector.countDocuments({ isActive: true });
    const totalVendors = await Vendor.countDocuments({ isActive: true });
    const totalTransactions = await WasteTransaction.countDocuments({ status: 'verified' });

    // Date boundaries — support ?month=5&year=2026 (month is 1-indexed)
    const now = new Date();
    const reqMonth = parseInt(req.query.month) - 1; // convert to 0-indexed
    const reqYear  = parseInt(req.query.year);
    const targetMonth = !isNaN(reqMonth) && !isNaN(reqYear) ? reqMonth : now.getMonth();
    const targetYear  = !isNaN(reqYear) ? reqYear : now.getFullYear();

    const startOfMonth = new Date(targetYear, targetMonth, 1, 0, 0, 0, 0);
    const endOfMonth   = new Date(targetYear, targetMonth + 1, 1, 0, 0, 0, 0); // exclusive

    const startOfLastMonth = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0);
    const endOfLastMonth   = startOfMonth; // same as startOfMonth

    // QR-scan transactions (all time + selected month + previous month)
    const [allQrTxns, monthlyQrTxns, lastMonthQrTxns] = await Promise.all([
      WasteTransaction.find({ status: 'verified' }),
      WasteTransaction.find({ status: 'verified', createdAt: { $gte: startOfMonth, $lt: endOfMonth } }),
      WasteTransaction.find({ status: 'verified', createdAt: { $gte: startOfLastMonth, $lt: endOfLastMonth } }),
    ]);

    // Marketplace sales (CollectorPurchaseRequest completions)
    const [allMarketSales, monthlyMarketSales, lastMonthMarketSales] = await Promise.all([
      CollectorPurchaseRequest.find({ status: 'completed' }).populate('userOffer', 'wasteType quantity'),
      CollectorPurchaseRequest.find({ status: 'completed', completedAt: { $gte: startOfMonth, $lt: endOfMonth } }).populate('userOffer', 'wasteType quantity'),
      CollectorPurchaseRequest.find({ status: 'completed', completedAt: { $gte: startOfLastMonth, $lt: endOfLastMonth } }).populate('userOffer', 'wasteType quantity'),
    ]);

    // Helper: sum waste from marketplace sales
    const marketWaste = (sales) => sales.reduce((sum, s) => sum + (s.userOffer?.quantity?.value || 0), 0);
    const marketPoints = (sales) => sales.reduce((sum, s) => sum + Math.floor((s.userOffer?.quantity?.value || 0) * 10), 0);

    // Combined totals
    const totalWaste =
      allQrTxns.reduce((sum, t) => sum + t.quantity.value, 0) +
      marketWaste(allMarketSales);

    const totalTransactionsCombined = allQrTxns.length + allMarketSales.length;

    const monthlyWaste  = monthlyQrTxns.reduce((sum, t) => sum + t.quantity.value, 0) + marketWaste(monthlyMarketSales);
    const monthlyPoints = monthlyQrTxns.reduce((sum, t) => sum + t.pointsEarned, 0)   + marketPoints(monthlyMarketSales);

    const lastMonthWaste  = lastMonthQrTxns.reduce((sum, t) => sum + t.quantity.value, 0) + marketWaste(lastMonthMarketSales);
    const lastMonthPoints = lastMonthQrTxns.reduce((sum, t) => sum + t.pointsEarned, 0)   + marketPoints(lastMonthMarketSales);

    const [monthlyNewUsers, lastMonthNewUsers] = await Promise.all([
      User.countDocuments({ createdAt: { $gte: startOfMonth, $lt: endOfMonth } }),
      User.countDocuments({ createdAt: { $gte: startOfLastMonth, $lt: endOfLastMonth } }),
    ]);

    // Waste by type — all time
    const wasteByType = {};
    allQrTxns.forEach(t => {
      wasteByType[t.wasteType] = (wasteByType[t.wasteType] || 0) + t.quantity.value;
    });
    allMarketSales.forEach(s => {
      const type = s.userOffer?.wasteType;
      const qty  = s.userOffer?.quantity?.value || 0;
      if (type) wasteByType[type] = (wasteByType[type] || 0) + qty;
    });

    // Waste by type — selected period only
    const wasteByTypePeriod = {};
    monthlyQrTxns.forEach(t => {
      wasteByTypePeriod[t.wasteType] = (wasteByTypePeriod[t.wasteType] || 0) + t.quantity.value;
    });
    monthlyMarketSales.forEach(s => {
      const type = s.userOffer?.wasteType;
      const qty  = s.userOffer?.quantity?.value || 0;
      if (type) wasteByTypePeriod[type] = (wasteByTypePeriod[type] || 0) + qty;
    });

    const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

    res.status(200).json({
      success: true,
      data: {
        period: {
          month: targetMonth + 1,
          year: targetYear,
          label: `${MONTH_NAMES[targetMonth]} ${targetYear}`,
          prevLabel: `${MONTH_NAMES[targetMonth === 0 ? 11 : targetMonth - 1]} ${targetMonth === 0 ? targetYear - 1 : targetYear}`,
        },
        overview: {
          totalUsers,
          totalCollectors,
          totalVendors,
          totalTransactions: totalTransactionsCombined,
          totalWaste
        },
        thisMonth: {
          transactions: monthlyQrTxns.length + monthlyMarketSales.length,
          waste: monthlyWaste,
          points: monthlyPoints,
          newUsers: monthlyNewUsers
        },
        lastMonth: {
          transactions: lastMonthQrTxns.length + lastMonthMarketSales.length,
          waste: lastMonthWaste,
          points: lastMonthPoints,
          newUsers: lastMonthNewUsers
        },
        wasteByType,
        wasteByTypePeriod
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// ===== USER MANAGEMENT =====

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Private (Admin)
exports.getUsers = async (req, res) => {
  try {
    const { search, status } = req.query;
    const query = { deletedAt: null }; // deleted accounts are hidden from the portal

    if (search) {
      query.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { email: { $regex: escapeRegex(search), $options: 'i' } }
      ];
    }

    if (status) {
      query.isActive = status === 'active';
    }

    const users = await User.find(query)
      .select('-password')
      .populate('badges', 'name icon level')
      .sort('-createdAt');

    res.status(200).json({
      success: true,
      count: users.length,
      data: users
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update user status
// @route   PUT /api/admin/users/:id/status
// @access  Private (Admin)
exports.updateUserStatus = async (req, res) => {
  try {
    const { isActive, reason } = req.body;

    const existing = await User.findById(req.params.id).select('isActive');
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { isActive },
      { new: true }
    ).select('-password');

    const emailSent = await notifyStatusChange(user, 'user', existing.isActive, reason);

    res.status(200).json({
      success: true,
      data: user,
      emailSent
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update user details
// @route   PUT /api/admin/users/:id
// @access  Private (Admin)
exports.updateUser = async (req, res) => {
  try {
    const { name, phone, isActive, reason } = req.body;
    const existing = await User.findById(req.params.id).select('isActive');
    if (!existing) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    if (await denyStatusChange(req, res, existing, isActive, 'users.deactivate')) return;

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { name, phone, isActive },
      { new: true, runValidators: true }
    ).select('-password');

    const emailSent = await notifyStatusChange(user, 'user', existing.isActive, reason);
    res.status(200).json({ success: true, data: user, emailSent });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete a user: removes their personal data and emails them (can't be undone)
// @route   DELETE /api/admin/users/:id
// @access  Private (users.delete)
exports.deleteUser = deleteAccountHandler('user', 'User');

// ===== COLLECTOR MANAGEMENT =====

// @desc    Create a new collector
// @route   POST /api/admin/collectors
// @access  Private (Admin)
exports.createCollector = async (req, res) => {
  try {
    const {
      name,
      password,
      phone,
      address,
      location,
      operatingHours,
      acceptedWasteTypes,
      description
    } = req.body;
    const email = normalizeEmail(req.body.email);

    const weakPassword = passwordProblem(password);
    if (weakPassword) {
      return res.status(400).json({ success: false, message: weakPassword });
    }

    if (!email || await emailInUse(email)) {
      return res.status(400).json({
        success: false,
        message: 'An account already exists with this email'
      });
    }

    const collector = await Collector.create({
      name,
      email,
      password,
      phone,
      address,
      location,
      operatingHours,
      acceptedWasteTypes,
      description,
      isVerified: true,
      verifiedBy: req.user._id
    });

    // Send welcome email (non-blocking)
    sendWelcomeEmail({ to: email, name, role: 'collector', password }).catch(err =>
      console.error('Welcome email failed:', err.message)
    );

    res.status(201).json({
      success: true,
      data: collector
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get all collectors
// @route   GET /api/admin/collectors
// @access  Private (Admin)
exports.getCollectors = async (req, res) => {
  try {
    const { search, status, verified } = req.query;
    const query = { deletedAt: null }; // deleted accounts are hidden from the portal

    if (search) {
      query.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { email: { $regex: escapeRegex(search), $options: 'i' } }
      ];
    }

    if (status) {
      query.isActive = status === 'active';
    }

    if (verified !== undefined) {
      query.isVerified = verified === 'true';
    }

    const collectors = await Collector.find(query)
      .select('-password')
      .sort('-createdAt');

    res.status(200).json({
      success: true,
      count: collectors.length,
      data: collectors
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update collector
// @route   PUT /api/admin/collectors/:id
// @access  Private (Admin)
exports.updateCollector = async (req, res) => {
  try {
    // `reason` only goes into the status email; it is never stored
    const { reason } = req.body;
    const updates = pick(req.body, COLLECTOR_EDITABLE);
    if (updates.isVerified === true) updates.verifiedBy = req.user._id; // who approved it

    const existing = await Collector.findById(req.params.id).select('isActive');
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Collector not found'
      });
    }
    if (await denyStatusChange(req, res, existing, updates.isActive, 'collectors.deactivate')) return;

    const collector = await Collector.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    ).select('-password');

    const emailSent = await notifyStatusChange(collector, 'collector', existing.isActive, reason);

    res.status(200).json({
      success: true,
      data: collector,
      emailSent
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete a collector: removes their personal data and emails them (can't be undone)
// @route   DELETE /api/admin/collectors/:id
// @access  Private (collectors.delete)
exports.deleteCollector = deleteAccountHandler('collector', 'Collector');

// ===== VENDOR MANAGEMENT =====

// @desc    Create a new vendor
// @route   POST /api/admin/vendors
// @access  Private (Admin)
exports.createVendor = async (req, res) => {
  try {
    const {
      name,
      password,
      phone,
      description,
      businessType,
      address,
      website,
      location
    } = req.body;
    const email = normalizeEmail(req.body.email);

    const weakPassword = passwordProblem(password);
    if (weakPassword) {
      return res.status(400).json({ success: false, message: weakPassword });
    }

    if (!email || await emailInUse(email)) {
      return res.status(400).json({
        success: false,
        message: 'An account already exists with this email'
      });
    }

    const vendor = await Vendor.create({
      name,
      email,
      password,
      phone,
      description,
      businessType,
      address,
      website,
      location,
      isVerified: true,
      verifiedBy: req.user._id
    });

    // Send welcome email (non-blocking)
    sendWelcomeEmail({ to: email, name, role: 'vendor', password }).catch(err =>
      console.error('Welcome email failed:', err.message)
    );

    res.status(201).json({
      success: true,
      data: vendor
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get all vendors
// @route   GET /api/admin/vendors
// @access  Private (Admin)
exports.getVendors = async (req, res) => {
  try {
    const { search, status, verified } = req.query;
    const query = { deletedAt: null }; // deleted accounts are hidden from the portal

    if (search) {
      query.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { email: { $regex: escapeRegex(search), $options: 'i' } }
      ];
    }

    if (status) {
      query.isActive = status === 'active';
    }

    if (verified !== undefined) {
      query.isVerified = verified === 'true';
    }

    const vendors = await Vendor.find(query)
      .select('-password')
      .sort('-createdAt');

    res.status(200).json({
      success: true,
      count: vendors.length,
      data: vendors
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update vendor
// @route   PUT /api/admin/vendors/:id
// @access  Private (Admin)
exports.updateVendor = async (req, res) => {
  try {
    // `reason` only goes into the status email; it is never stored
    const { reason } = req.body;
    const updates = pick(req.body, VENDOR_EDITABLE);
    if (updates.isVerified === true) updates.verifiedBy = req.user._id; // who approved it

    const existing = await Vendor.findById(req.params.id).select('isActive');
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }
    if (await denyStatusChange(req, res, existing, updates.isActive, 'vendors.deactivate')) return;

    const vendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    ).select('-password');

    const emailSent = await notifyStatusChange(vendor, 'vendor', existing.isActive, reason);

    res.status(200).json({
      success: true,
      data: vendor,
      emailSent
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete a vendor: removes their personal data and emails them (can't be undone)
// @route   DELETE /api/admin/vendors/:id
// @access  Private (vendors.delete)
exports.deleteVendor = deleteAccountHandler('vendor', 'Vendor');

// ===== CHALLENGE & BADGE MANAGEMENT =====

// @desc    Create a new challenge
// @route   POST /api/admin/challenges
// @access  Private (Admin)
exports.createChallenge = async (req, res) => {
  try {
    const challenge = await Challenge.create(req.body);

    res.status(201).json({
      success: true,
      data: challenge
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get all challenges
// @route   GET /api/admin/challenges
// @access  Private (Admin)
exports.getChallenges = async (req, res) => {
  try {
    const challenges = await Challenge.find().sort('-createdAt');

    res.status(200).json({
      success: true,
      count: challenges.length,
      data: challenges
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update a challenge
// @route   PUT /api/admin/challenges/:id
// @access  Private (Admin)
exports.updateChallenge = async (req, res) => {
  try {
    // Participants and their progress aren't editable from here
    const updates = pick(req.body, ['title', 'description', 'icon', 'type', 'goal', 'reward', 'startDate', 'endDate', 'isActive']);
    const challenge = await Challenge.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    );

    if (!challenge) {
      return res.status(404).json({
        success: false,
        message: 'Challenge not found'
      });
    }

    res.status(200).json({
      success: true,
      data: challenge
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Create a new badge
// @route   POST /api/admin/badges
// @access  Private (Admin)
exports.createBadge = async (req, res) => {
  try {
    const badge = await Badge.create(req.body);

    res.status(201).json({
      success: true,
      data: badge
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get all badges
// @route   GET /api/admin/badges
// @access  Private (Admin)
exports.getBadges = async (req, res) => {
  try {
    const badges = await Badge.find().sort('level');

    res.status(200).json({
      success: true,
      count: badges.length,
      data: badges
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// ===== ANALYTICS =====

// @desc    Get system analytics
// @route   GET /api/admin/analytics
// @access  Private (Admin)
exports.getAnalytics = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const dateFilter = {};
    if (startDate) dateFilter.$gte = new Date(startDate);
    if (endDate) dateFilter.$lte = new Date(endDate);

    const query = Object.keys(dateFilter).length > 0 
      ? { createdAt: dateFilter, status: 'verified' } 
      : { status: 'verified' };

    const transactions = await WasteTransaction.find(query);

    // Calculate statistics
    const totalWaste = transactions.reduce((sum, t) => sum + t.quantity.value, 0);
    const totalPoints = transactions.reduce((sum, t) => sum + t.pointsEarned, 0);

    // By waste type
    const byWasteType = {};
    transactions.forEach(t => {
      if (!byWasteType[t.wasteType]) {
        byWasteType[t.wasteType] = { quantity: 0, transactions: 0, points: 0 };
      }
      byWasteType[t.wasteType].quantity += t.quantity.value;
      byWasteType[t.wasteType].transactions += 1;
      byWasteType[t.wasteType].points += t.pointsEarned;
    });

    // Top collectors
    const collectorStats = {};
    transactions.forEach(t => {
      const collectorId = t.collector.toString();
      if (!collectorStats[collectorId]) {
        collectorStats[collectorId] = { collectorId, waste: 0, transactions: 0 };
      }
      collectorStats[collectorId].waste += t.quantity.value;
      collectorStats[collectorId].transactions += 1;
    });

    const topCollectors = await Promise.all(
      Object.values(collectorStats)
        .sort((a, b) => b.waste - a.waste)
        .slice(0, 10)
        .map(async (stat) => {
          const collector = await Collector.findById(stat.collectorId).select('name address');
          return { ...stat, collector };
        })
    );

    // Top users
    const userStats = {};
    transactions.forEach(t => {
      const userId = t.user.toString();
      if (!userStats[userId]) {
        userStats[userId] = { userId, waste: 0, points: 0 };
      }
      userStats[userId].waste += t.quantity.value;
      userStats[userId].points += t.pointsEarned;
    });

    const topUsers = await Promise.all(
      Object.values(userStats)
        .sort((a, b) => b.points - a.points)
        .slice(0, 10)
        .map(async (stat) => {
          const user = await User.findById(stat.userId).select('name email');
          return { ...stat, user };
        })
    );

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalTransactions: transactions.length,
          totalWaste,
          totalPoints,
          uniqueUsers: new Set(transactions.map(t => t.user.toString())).size
        },
        byWasteType,
        topCollectors,
        topUsers
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// ===== APP CONFIGURATION =====

const DEFAULT_CONFIGS = [
  {
    key: 'waste_categories',
    value: [
      { label: 'E-waste', value: 'E-waste', icon: '📱', color: '#FF6B6B' },
      { label: 'Plastic', value: 'Plastic', icon: '♻️', color: '#4ECDC4' },
      { label: 'Polythene', value: 'Polythene', icon: '🛍️', color: '#45B7D1' },
      { label: 'Glass', value: 'Glass', icon: '🍾', color: '#96CEB4' },
      { label: 'Paper', value: 'Paper', icon: '📄', color: '#FFEAA7' },
      { label: 'Metal', value: 'Metal', icon: '🔩', color: '#DFE6E9' },
      { label: 'Organic', value: 'Organic', icon: '🌱', color: '#00B894' }
    ],
    description: 'List of waste categories accepted by the platform',
    category: 'categories'
  },
  {
    key: 'collector_search_radius_km',
    value: 10,
    description: 'Default radius in km to search for collectors',
    category: 'collection'
  },
  {
    key: 'points_per_kg',
    value: { ...DEFAULT_POINTS_PER_KG },
    description: 'Points awarded per kg for each waste type',
    category: 'rewards'
  },
  {
    key: 'cash_per_kg',
    value: { ...DEFAULT_CASH_PER_KG },
    description: 'Cash (LKR) awarded per kg for each waste type',
    category: 'rewards'
  },
  {
    key: 'max_offer_images',
    value: 5,
    description: 'Maximum number of images allowed per offer',
    category: 'offers'
  },
  {
    key: 'max_offer_video_seconds',
    value: 60,
    description: 'Maximum video duration in seconds per offer',
    category: 'offers'
  },
  {
    key: 'faq_items',
    value: DEFAULT_FAQ_ITEMS,
    description: 'Help & FAQ entries shown in the mobile app, filtered by role',
    category: 'content'
  },
  {
    key: 'support_contact',
    value: DEFAULT_SUPPORT_CONTACT,
    description: 'Support contact details shown in the app and on the login screen',
    category: 'content'
  }
];

// @desc    Get all app configuration
// @route   GET /api/admin/config
// @access  Private (Admin)
exports.getAppConfig = async (req, res) => {
  try {
    let configs = await AppConfig.find();

    // Seed defaults if empty
    if (configs.length === 0) {
      await AppConfig.insertMany(DEFAULT_CONFIGS);
      configs = await AppConfig.find();
    }

    // Start from the defaults so keys added after this deployment was first
    // configured still reach the portal — seeding only fires on an empty
    // collection, which never happens again once an admin has saved anything.
    const configObj = {};
    DEFAULT_CONFIGS.forEach(d => {
      configObj[d.key] = d.value;
    });
    configs.forEach(c => {
      configObj[c.key] = c.value;
    });

    res.status(200).json({
      success: true,
      data: configObj
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update a single app config key
// @route   PUT /api/admin/config
// @access  Private (Admin)
exports.updateAppConfig = async (req, res) => {
  try {
    const { key, value } = req.body;

    if (!key || value === undefined) {
      return res.status(400).json({
        success: false,
        message: 'key and value are required'
      });
    }

    // Help Content settings and Configuration settings share this route
    const isContent = CONTENT_CONFIG_KEYS.includes(key);
    if (!(await can(req, isContent ? 'content.edit' : 'config.edit'))) {
      return res.status(403).json({
        success: false,
        message: `You don't have permission to edit ${isContent ? 'help content' : 'configuration'}`
      });
    }

    const config = await AppConfig.findOneAndUpdate(
      { key },
      { key, value },
      { new: true, upsert: true, runValidators: true }
    );

    res.status(200).json({
      success: true,
      data: config
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// ===== TRANSACTIONS =====

// @desc    List transactions of one type — drop-offs and marketplace sales between
//          users and collectors, purchases between collectors and vendors, and
//          reward redemptions — paged, with a summary over all matching records
// @route   GET /api/admin/transactions?type=dropoff|user-sale|vendor-sale|redemption&status=&page=&limit=
// @access  Private (transactions.view)
exports.getTransactions = async (req, res) => {
  try {
    const result = await listTransactions(req.query);
    res.status(200).json({ success: true, count: result.data.length, ...result });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message
    });
  }
};
