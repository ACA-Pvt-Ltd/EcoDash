const Collector = require('../models/Collector');
const { updateProfileAndRespond } = require('../services/profileUpdate');
const User = require('../models/User');
const Vendor = require('../models/Vendor');
const WasteTransaction = require('../models/WasteTransaction');
const WasteOffer = require('../models/WasteOffer');
const WastePurchase = require('../models/WastePurchase');
const UserWasteOffer = require('../models/UserWasteOffer');
const CollectorPurchaseRequest = require('../models/CollectorPurchaseRequest');
const Badge = require('../models/Badge');
const { calculatePoints, calculateCash, checkBadgeEligibility } = require('../utils/helpers');
const { getRewardRates } = require('../services/rewardRates');

// Largest single drop-off a collector can record; guards against typos and abuse
const MAX_DROPOFF_KG = 1000;

// "alice@gmail.com" → "a***@gmail.com", "0771234567" → "07*****567": enough to
// confirm who is at the counter without handing out full contact details
const maskEmail = (email = '') => email.replace(/^(.)[^@]*(@.*)$/, (m, first, domain) => `${first}***${domain}`);
const maskPhone = (phone = '') => (phone.length > 5 ? `${phone.slice(0, 2)}${'*'.repeat(phone.length - 5)}${phone.slice(-3)}` : phone);
const { refreshPerformanceSafely } = require('../utils/collectorPerformance');
const { offerMediaFromRequest } = require('../services/offerMedia');

// @desc    Get collector dashboard
// @route   GET /api/collectors/dashboard
// @access  Private (Collector)
exports.getDashboard = async (req, res) => {
  try {
    // Scores are otherwise only refreshed on write, so a collector who has gone
    // quiet would keep a stale 30-day figure. Refresh their own view on load.
    await refreshPerformanceSafely(req.user._id);

    const collector = await Collector.findById(req.user._id);

    // Get today's stats
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const todayTransactions = await WasteTransaction.find({
      collector: req.user._id,
      createdAt: { $gte: today },
      status: 'verified'
    });

    const todayWaste = todayTransactions.reduce((sum, t) => sum + t.quantity.value, 0);

    // Get this month's stats
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const monthTransactions = await WasteTransaction.find({
      collector: req.user._id,
      createdAt: { $gte: startOfMonth },
      status: 'verified'
    });

    const monthWaste = monthTransactions.reduce((sum, t) => sum + t.quantity.value, 0);

    // Waste breakdown
    const wasteBreakdown = {};
    monthTransactions.forEach(t => {
      wasteBreakdown[t.wasteType] = (wasteBreakdown[t.wasteType] || 0) + t.quantity.value;
    });

    res.status(200).json({
      success: true,
      data: {
        collector: {
          name: collector.name,
          totalWasteCollected: collector.totalWasteCollected,
          totalTransactions: collector.totalTransactions,
          acceptedWasteTypes: collector.acceptedWasteTypes
        },
        today: {
          transactions: todayTransactions.length,
          wasteCollected: todayWaste
        },
        thisMonth: {
          transactions: monthTransactions.length,
          wasteCollected: monthWaste,
          wasteBreakdown
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Verify waste drop-off (QR scan)
// @route   POST /api/collectors/verify-dropoff
// @access  Private (Collector)
exports.verifyDropoff = async (req, res) => {
  try {
    // Any cashAmount in the body is ignored: cash is worked out here from the configured rates
    const { userId, wasteType, unit, qrCodeScanned, notes, rewardType } = req.body;
    const quantity = Number(req.body.quantity);

    // Validate inputs
    if (!userId || !wasteType || !req.body.quantity) {
      return res.status(400).json({
        success: false,
        message: 'Please provide userId, wasteType, and quantity'
      });
    }

    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_DROPOFF_KG) {
      return res.status(400).json({
        success: false,
        message: `Quantity must be more than 0 and at most ${MAX_DROPOFF_KG} kg`
      });
    }

    // Validate reward type
    const selectedRewardType = rewardType || 'points';
    if (!['points', 'cash'].includes(selectedRewardType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid reward type. Must be either "points" or "cash"'
      });
    }

    // Check if collector accepts this waste type
    if (!req.user.acceptedWasteTypes.includes(wasteType)) {
      return res.status(400).json({
        success: false,
        message: `This collection point does not accept ${wasteType}`
      });
    }

    // Find user (closed and deactivated accounts can't receive rewards)
    const user = await User.findOne({ _id: userId, deletedAt: null, isActive: true });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Rates come from the admin's configuration, never from the app
    const { pointsPerKg, cashPerKg } = await getRewardRates();
    const pointsEarned = calculatePoints(wasteType, quantity, pointsPerKg);
    const finalCashAmount = selectedRewardType === 'cash' ? calculateCash(wasteType, quantity, cashPerKg) : 0;

    // Create waste transaction
    const transaction = await WasteTransaction.create({
      user: userId,
      collector: req.user._id,
      wasteType,
      quantity: {
        value: quantity,
        unit: unit || 'kg'
      },
      pointsEarned: selectedRewardType === 'points' ? pointsEarned : 0,
      rewardType: selectedRewardType,
      cashAmount: finalCashAmount,
      status: 'verified',
      qrCodeScanned: qrCodeScanned || false,
      notes,
      verifiedAt: new Date(),
      location: {
        type: 'Point',
        coordinates: req.user.location.coordinates
      }
    });

    // Update user stats based on reward type
    if (selectedRewardType === 'points') {
      user.points += pointsEarned;
      
      // Check for badge eligibility only for points
      const allBadges = await Badge.find({ isActive: true });
      const newBadges = await checkBadgeEligibility(user, allBadges);
      
      if (newBadges.length > 0) {
        user.badges.push(...newBadges);
        // Award bonus points for badges
        newBadges.forEach(badgeId => {
          const badge = allBadges.find(b => b._id.toString() === badgeId.toString());
          if (badge && badge.points) {
            user.points += badge.points;
          }
        });
      }
      
      user.totalWasteDisposed += quantity;
      await user.save();

      // Update collector stats
      req.user.totalWasteCollected += quantity;
      req.user.totalTransactions += 1;
      await req.user.save();
      await refreshPerformanceSafely(req.user._id);

      // Populate the transaction for response
      await transaction.populate('user', 'name email');

      res.status(201).json({
        success: true,
        data: {
          transaction,
          newBadges: newBadges.length > 0 ? newBadges : null
        },
        message: `Successfully verified drop-off. User earned ${pointsEarned} points!`
      });
    } else {
      // Cash reward - no points or badges
      user.cashEarned = (user.cashEarned || 0) + finalCashAmount;
      user.totalWasteDisposed += quantity;
      await user.save();

      // Update collector stats
      req.user.totalWasteCollected += quantity;
      req.user.totalTransactions += 1;
      await req.user.save();
      await refreshPerformanceSafely(req.user._id);

      // Populate the transaction for response
      await transaction.populate('user', 'name email');

      res.status(201).json({
        success: true,
        data: {
          transaction,
          newBadges: null
        },
        message: `Successfully verified drop-off. User earned LKR ${finalCashAmount.toFixed(2)} cash!`
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get collector's transactions
// @route   GET /api/collectors/transactions
// @access  Private (Collector)
exports.getTransactions = async (req, res) => {
  try {
    const { status, startDate, endDate, wasteType } = req.query;

    const query = { collector: req.user._id };

    if (status) {
      query.status = status;
    }

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = new Date(startDate);
      }
      if (endDate) {
        query.createdAt.$lte = new Date(endDate);
      }
    }

    if (wasteType) {
      query.wasteType = wasteType;
    }

    const transactions = await WasteTransaction.find(query)
      .populate('user', 'name email phone')
      .sort('-createdAt');

    res.status(200).json({
      success: true,
      count: transactions.length,
      data: transactions
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get collection reports
// @route   GET /api/collectors/reports
// @access  Private (Collector)
exports.getReports = async (req, res) => {
  try {
    const { period = 'month', year, month } = req.query;

    let startDate, endDate;

    if (period === 'day') {
      startDate = new Date();
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date();
      endDate.setHours(23, 59, 59, 999);
    } else if (period === 'week') {
      startDate = new Date();
      startDate.setDate(startDate.getDate() - 7);
      endDate = new Date();
    } else if (period === 'month') {
      if (year && month) {
        startDate = new Date(year, month - 1, 1);
        endDate = new Date(year, month, 0, 23, 59, 59, 999);
      } else {
        startDate = new Date();
        startDate.setDate(1);
        startDate.setHours(0, 0, 0, 0);
        endDate = new Date();
      }
    } else if (period === 'year') {
      const currentYear = year || new Date().getFullYear();
      startDate = new Date(currentYear, 0, 1);
      endDate = new Date(currentYear, 11, 31, 23, 59, 59, 999);
    }

    const transactions = await WasteTransaction.find({
      collector: req.user._id,
      status: 'verified',
      createdAt: { $gte: startDate, $lte: endDate }
    });

    // Calculate statistics
    const totalTransactions = transactions.length;
    const totalWaste = transactions.reduce((sum, t) => sum + t.quantity.value, 0);
    const totalPoints = transactions.reduce((sum, t) => sum + t.pointsEarned, 0);

    // Waste breakdown by type
    const wasteByType = {};
    transactions.forEach(t => {
      if (!wasteByType[t.wasteType]) {
        wasteByType[t.wasteType] = {
          quantity: 0,
          transactions: 0,
          points: 0
        };
      }
      wasteByType[t.wasteType].quantity += t.quantity.value;
      wasteByType[t.wasteType].transactions += 1;
      wasteByType[t.wasteType].points += t.pointsEarned;
    });

    // Daily breakdown (for charts)
    const dailyStats = {};
    transactions.forEach(t => {
      const date = t.createdAt.toISOString().split('T')[0];
      if (!dailyStats[date]) {
        dailyStats[date] = {
          date,
          quantity: 0,
          transactions: 0,
          points: 0
        };
      }
      dailyStats[date].quantity += t.quantity.value;
      dailyStats[date].transactions += 1;
      dailyStats[date].points += t.pointsEarned;
    });

    res.status(200).json({
      success: true,
      data: {
        period,
        startDate,
        endDate,
        summary: {
          totalTransactions,
          totalWaste,
          totalPoints,
          uniqueUsers: new Set(transactions.map(t => t.user.toString())).size
        },
        wasteByType,
        dailyStats: Object.values(dailyStats).sort((a, b) => 
          new Date(a.date) - new Date(b.date)
        )
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update collector profile
// @route   PUT /api/collectors/profile
// @access  Private (Collector)
exports.updateProfile = async (req, res) =>
  updateProfileAndRespond(res, Collector, req.user._id, req.body,
    ['name', 'phone', 'address', 'description', 'acceptedWasteTypes', 'operatingHours']);

// @desc    Get collector's inventory breakdown by waste type
// @route   GET /api/collectors/inventory
// @access  Private (Collector)
exports.getInventory = async (req, res) => {
  try {
    // Get all verified transactions for this collector
    const transactions = await WasteTransaction.find({
      collector: req.user._id,
      status: 'verified'
    });

    // Get active offers for this collector
    const activeOffers = await WasteOffer.find({
      collector: req.user._id,
      status: { $in: ['available', 'reserved'] }
    });

    // Get pending and accepted purchase requests
    const purchases = await WastePurchase.find({
      collector: req.user._id,
      status: { $in: ['pending', 'accepted'] }
    });

    // Get completed purchases (sold history)
    const soldPurchases = await WastePurchase.find({
      collector: req.user._id,
      status: 'completed'
    });

    // Waste bought from users through the marketplace (completed pickups) is stock too
    const completedPickups = await CollectorPurchaseRequest.find({
      collector: req.user._id,
      status: 'completed'
    }).populate('userOffer', 'wasteType quantity');

    // Calculate quantities in offers and purchases by waste type
    const offeredQuantities = {};
    activeOffers.forEach(offer => {
      offeredQuantities[offer.wasteType] = (offeredQuantities[offer.wasteType] || 0) + offer.quantity.value;
    });

    const pendingQuantities = {};
    purchases.forEach(purchase => {
      pendingQuantities[purchase.wasteType] = (pendingQuantities[purchase.wasteType] || 0) + purchase.quantity.value;
    });

    const soldQuantities = {};
    soldPurchases.forEach(purchase => {
      soldQuantities[purchase.wasteType] = (soldQuantities[purchase.wasteType] || 0) + purchase.quantity.value;
    });

    // Calculate inventory by waste type
    const inventory = {};
    const entryFor = (wasteType, unit) => {
      if (!inventory[wasteType]) {
        inventory[wasteType] = {
          wasteType,
          totalQuantity: 0,
          unit: unit || 'kg',
          transactions: 0,
          pickups: 0,
          totalPoints: 0,
          status: {
            available: 0,
            inOffers: 0,
            pending: 0,
            sold: 0
          }
        };
      }
      return inventory[wasteType];
    };

    transactions.forEach(t => {
      const entry = entryFor(t.wasteType, t.quantity.unit);
      entry.totalQuantity += t.quantity.value;
      entry.transactions += 1;
      entry.totalPoints += t.pointsEarned;
    });

    // Stock is counted in kg; pickups listed in pieces, items or bags can't be added to it
    completedPickups.forEach(p => {
      const offer = p.userOffer;
      if (!offer || !offer.wasteType || !(offer.quantity?.value > 0)) return;
      if ((offer.quantity.unit || 'kg') !== 'kg') return;
      const entry = entryFor(offer.wasteType, 'kg');
      entry.totalQuantity += offer.quantity.value;
      entry.pickups += 1;
    });

    // Calculate status breakdown for each waste type
    Object.keys(inventory).forEach(wasteType => {
      const inOffers = offeredQuantities[wasteType] || 0;
      const pending = pendingQuantities[wasteType] || 0;
      const sold = soldQuantities[wasteType] || 0;
      const total = inventory[wasteType].totalQuantity;

      inventory[wasteType].status.inOffers = inOffers;
      inventory[wasteType].status.pending = pending;
      inventory[wasteType].status.sold = sold;
      inventory[wasteType].status.available = Math.max(0, total - inOffers - pending - sold);
    });

    res.status(200).json({
      success: true,
      data: Object.values(inventory)
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get nearby vendors list
// @route   GET /api/collectors/vendors
// @access  Private (Collector)
exports.getVendors = async (req, res) => {
  try {
    // Show all active vendors (removed location filter and verification requirement)
    const vendors = await Vendor.find({ isActive: true })
      .select('name description logo businessType address website phone location averageRating ratingCount')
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

// @desc    Get user by QR code
// @route   POST /api/collectors/verify-qr
// @access  Private (Collector)
exports.getUserByQR = async (req, res) => {
  try {
    const { qrCode } = req.body;

    if (!qrCode) {
      return res.status(400).json({
        success: false,
        message: 'Please provide QR code'
      });
    }

    let userId = qrCode;

    // Try to parse QR code if it's JSON
    try {
      const qrData = JSON.parse(qrCode);
      // Support both 'id' and 'userId' fields in QR code
      if (qrData.id) {
        userId = qrData.id;
      } else if (qrData.userId) {
        userId = qrData.userId;
      } else if (qrData._id) {
        userId = qrData._id;
      }
    } catch {
      // QR code is plain user ID or QR string
    }

    // Look up user by _id first (most common case); closed or deactivated accounts don't count
    const FIELDS = 'name email phone points totalWasteDisposed badges createdAt';
    const active = { deletedAt: null, isActive: true };
    let user = /^[a-f\d]{24}$/i.test(String(userId))
      ? await User.findOne({ _id: userId, ...active }).select(FIELDS).lean()
      : null;

    // If not found by _id, try by qrCode field
    if (!user && typeof qrCode === 'string') {
      user = await User.findOne({ qrCode, ...active }).select(FIELDS).lean();
    }
    if (user) {
      user.email = maskEmail(user.email);
      user.phone = maskPhone(user.phone);
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found. Please check the QR code.'
      });
    }

    // Get user's recent transactions
    const recentTransactions = await WasteTransaction.find({
      user: user._id,
      collector: req.user._id
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('wasteType quantity pointsEarned createdAt');

    res.status(200).json({
      success: true,
      data: {
        user,
        recentTransactions,
        lastDropoff: recentTransactions.length > 0 ? recentTransactions[0].createdAt : null
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Create waste offer
// @route   POST /api/collectors/offers
// @access  Private (Collector)
exports.createOffer = async (req, res) => {
  try {
    const { wasteType, quantity, minPricePerKg, description, expiresAt } = req.body;

    if (!wasteType || !quantity || !minPricePerKg) {
      return res.status(400).json({
        success: false,
        message: 'Please provide wasteType, quantity, and minPricePerKg'
      });
    }

    // Photos and video: Cloudinary URLs the app uploaded, or files sent here by older apps
    let imageUrls, videoUrl;
    try {
      ({ images: imageUrls, video: videoUrl } = offerMediaFromRequest(req));
    } catch (mediaError) {
      return res.status(mediaError.status || 400).json({ success: false, message: mediaError.message });
    }

    const collector = await Collector.findById(req.user._id);

    const offer = await WasteOffer.create({
      collector: req.user._id,
      wasteType,
      quantity: {
        value: quantity,
        unit: 'kg'
      },
      minPricePerKg,
      description,
      images: imageUrls,
      video: videoUrl,
      expiresAt: expiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      location: collector.location
    });

    res.status(201).json({
      success: true,
      data: offer,
      message: 'Offer created successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get collector's offers
// @route   GET /api/collectors/offers
// @access  Private (Collector)
exports.getOffers = async (req, res) => {
  try {
    const { status = 'all' } = req.query;

    let query = { collector: req.user._id };
    
    if (status !== 'all') {
      query.status = status;
    }

    const offers = await WasteOffer.find(query)
      .sort('-createdAt');

    res.status(200).json({
      success: true,
      count: offers.length,
      data: offers
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update/Delete offer
// @route   PUT /api/collectors/offers/:id
// @route   DELETE /api/collectors/offers/:id
// @access  Private (Collector)
exports.updateOffer = async (req, res) => {
  try {
    const offer = await WasteOffer.findOne({
      _id: req.params.id,
      collector: req.user._id
    });

    if (!offer) {
      return res.status(404).json({
        success: false,
        message: 'Offer not found'
      });
    }

    // Once a vendor has reserved or bought it, the offer is part of that deal
    if (offer.status !== 'available') {
      return res.status(400).json({
        success: false,
        message: `This offer is ${offer.status} and can no longer be edited`
      });
    }

    // Only the listing details; owner, status and media aren't editable here
    const EDITABLE = ['wasteType', 'quantity', 'minPricePerKg', 'description', 'expiresAt'];
    const updates = Object.fromEntries(EDITABLE.filter((k) => req.body[k] !== undefined).map((k) => [k, req.body[k]]));

    const updatedOffer = await WasteOffer.findOneAndUpdate(
      { _id: req.params.id, collector: req.user._id, status: 'available' },
      updates,
      { new: true, runValidators: true }
    );

    res.status(200).json({
      success: true,
      data: updatedOffer
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

exports.deleteOffer = async (req, res) => {
  try {
    // Only an available offer can be deleted: a reserved or sold one is
    // referenced by a vendor's purchase, which would be left pointing at
    // nothing.
    const offer = await WasteOffer.findOneAndDelete({
      _id: req.params.id,
      collector: req.user._id,
      status: { $in: ['available', 'cancelled'] }
    });

    if (!offer) {
      const existing = await WasteOffer.findOne({ _id: req.params.id, collector: req.user._id }).select('status');
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Offer not found'
        });
      }
      return res.status(400).json({
        success: false,
        message: `This offer is ${existing.status} and can no longer be deleted`
      });
    }

    res.status(200).json({
      success: true,
      message: 'Offer deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get purchase requests for collector
// @route   GET /api/collectors/purchase-requests
// @access  Private (Collector)
exports.getPurchaseRequests = async (req, res) => {
  try {
    const { status = 'all' } = req.query;

    let query = { collector: req.user._id };
    
    if (status !== 'all') {
      query.status = status;
    }

    const purchases = await WastePurchase.find(query)
      .populate('vendor', 'name address phone businessType')
      .populate('offer', 'wasteType quantity')
      .sort('-createdAt');

    res.status(200).json({
      success: true,
      count: purchases.length,
      data: purchases
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Accept purchase request
// @route   PUT /api/collectors/purchase-requests/:id/accept
// @access  Private (Collector)
exports.acceptPurchaseRequest = async (req, res) => {
  try {
    const { notes, pickupDate } = req.body || {};

    const purchase = await WastePurchase.findOne({
      _id: req.params.id,
      collector: req.user._id,
      status: 'pending'
    });

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: 'Purchase request not found or already processed'
      });
    }

    purchase.status = 'accepted';
    purchase.collectorResponse = {
      status: 'accepted',
      message: notes || 'Accepted',
      respondedAt: new Date()
    };
    if (notes) {
      purchase.collectorNotes = notes;
    }
    if (pickupDate) {
      purchase.pickupDate = pickupDate;
    }

    await purchase.save();
    await refreshPerformanceSafely(req.user._id);
    await purchase.populate('vendor', 'name phone');

    // Update the linked offer status to 'sold' if it exists
    if (purchase.offer) {
      const WasteOffer = require('../models/WasteOffer');
      await WasteOffer.findByIdAndUpdate(purchase.offer, { status: 'sold' });
    }

    // TODO: Send notification to vendor

    res.status(200).json({
      success: true,
      data: purchase,
      message: 'Purchase request accepted'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Reject purchase request
// @route   PUT /api/collectors/purchase-requests/:id/reject
// @access  Private (Collector)
exports.rejectPurchaseRequest = async (req, res) => {
  try {
    const { reason } = req.body || {};

    const purchase = await WastePurchase.findOne({
      _id: req.params.id,
      collector: req.user._id,
      status: 'pending'
    });

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: 'Purchase request not found or already processed'
      });
    }

    purchase.status = 'rejected';
    purchase.collectorResponse = {
      status: 'rejected',
      message: reason || 'Rejected by collector',
      respondedAt: new Date()
    };
    if (reason) {
      purchase.collectorNotes = reason;
    }

    await purchase.save();
    await refreshPerformanceSafely(req.user._id);
    await purchase.populate('vendor', 'name phone');

    // Release the offer back to available so other vendors can purchase it
    if (purchase.offer) {
      const WasteOffer = require('../models/WasteOffer');
      await WasteOffer.findByIdAndUpdate(purchase.offer, { status: 'available' });
    }

    // TODO: Send notification to vendor

    res.status(200).json({
      success: true,
      data: purchase,
      message: 'Purchase request rejected'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Counter-offer for purchase request
// @route   PUT /api/collectors/purchase-requests/:id/counter
// @access  Private (Collector)
exports.counterOffer = async (req, res) => {
  try {
    const { counterPrice, message } = req.body;

    if (!counterPrice) {
      return res.status(400).json({
        success: false,
        message: 'Please provide counter price'
      });
    }

    const purchase = await WastePurchase.findOne({
      _id: req.params.id,
      collector: req.user._id,
      status: 'pending'
    });

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: 'Purchase request not found or already processed'
      });
    }

    purchase.collectorResponse = {
      status: 'counter-offered',
      counterPrice,
      message: message || `Counter offer: Rs. ${counterPrice}/kg`,
      respondedAt: new Date()
    };

    await purchase.save();
    await refreshPerformanceSafely(req.user._id);
    await purchase.populate('vendor', 'name phone');

    // TODO: Send notification to vendor

    res.status(200).json({
      success: true,
      data: purchase,
      message: 'Counter offer sent successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Complete purchase (mark as delivered)
// @route   PUT /api/collectors/purchase-requests/:id/complete
// @access  Private (Collector)
exports.completePurchase = async (req, res) => {
  try {
    const purchase = await WastePurchase.findOne({
      _id: req.params.id,
      collector: req.user._id,
      status: 'accepted'
    });

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: 'Purchase not found or not in accepted status'
      });
    }

    purchase.status = 'completed';
    purchase.actualPickupDate = new Date();

    // Update collector's inventory (reduce quantity)
    const collector = await Collector.findById(req.user._id);
    // You might want to implement inventory tracking here

    await purchase.save();

    res.status(200).json({
      success: true,
      data: purchase,
      message: 'Purchase completed successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// ====== USER-TO-COLLECTOR MARKETPLACE ENDPOINTS ======

// Browse available user waste offers
exports.browseUserOffers = async (req, res) => {
  try {
    const { wasteType, city, minQuantity, maxQuantity, sortBy = 'createdAt' } = req.query;

    // Build query
    let query = { status: 'available' };

    // Filter by waste type if provided
    if (wasteType) {
      query.wasteType = wasteType;
    }

    // Filter by city if provided
    if (city) {
      query['location.city'] = { $regex: city, $options: 'i' };
    }

    // Filter by quantity range
    if (minQuantity || maxQuantity) {
      query['quantity.value'] = {};
      if (minQuantity) query['quantity.value'].$gte = parseFloat(minQuantity);
      if (maxQuantity) query['quantity.value'].$lte = parseFloat(maxQuantity);
    }

    // Ensure offers are currently available (within date range)
    const now = new Date();
    query.availableFrom = { $lte: now };
    query.$or = [
      { availableUntil: { $gte: now } },
      { availableUntil: null }
    ];

    const offers = await UserWasteOffer.find(query)
      .populate('user', 'name email phone address')
      .sort({ [sortBy]: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: offers.length,
      data: offers
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Create a purchase request for a user's waste offer
exports.createUserPurchaseRequest = async (req, res) => {
  try {
    const { offerId } = req.params;
    const { offeredPrice, message, proposedPickupTime } = req.body;

    // Validate required fields
    if (!offeredPrice || !proposedPickupTime) {
      return res.status(400).json({
        success: false,
        message: 'Please provide offered price and proposed pickup time'
      });
    }

    const price = Number(offeredPrice);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ success: false, message: 'Please provide a valid offered price' });
    }

    // Claim the offer atomically: two collectors bidding at once can't both get it
    const offer = await UserWasteOffer.findOneAndUpdate(
      { _id: offerId, status: 'available' },
      { status: 'pending' },
      { new: true }
    );
    if (!offer) {
      const exists = await UserWasteOffer.exists({ _id: offerId });
      return res.status(exists ? 400 : 404).json({
        success: false,
        message: exists ? 'This offer is no longer available' : 'Waste offer not found'
      });
    }

    // Create purchase request; give the offer back if that fails
    let purchaseRequest;
    try {
      purchaseRequest = await CollectorPurchaseRequest.create({
        userOffer: offerId,
        collector: req.user._id,
        user: offer.user,
        offeredPrice: price,
        proposedPrice: price, // Same as offeredPrice initially
        message,
        proposedPickupTime: new Date(proposedPickupTime)
      });
    } catch (createError) {
      await UserWasteOffer.updateOne({ _id: offerId, status: 'pending' }, { status: 'available' });
      throw createError;
    }

    // Populate the request before sending response
    const populatedRequest = await CollectorPurchaseRequest.findById(purchaseRequest._id)
      .populate('userOffer')
      .populate('collector', 'name email phone')
      .populate('user', 'name email phone');

    res.status(201).json({
      success: true,
      data: populatedRequest,
      message: 'Purchase request sent successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Get collector's purchase requests (sent to users)
exports.getMyUserPurchaseRequests = async (req, res) => {
  try {
    const { status } = req.query;

    let query = { collector: req.user._id };
    if (status) {
      query.status = status;
    }

    const requests = await CollectorPurchaseRequest.find(query)
      .populate('userOffer')
      .populate('user', 'name email phone address')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: requests.length,
      data: requests
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Complete the user waste pickup (after user accepted)
exports.completeUserWastePickup = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { paymentAmount } = req.body; // Amount collector pays to user

    if (paymentAmount !== undefined && paymentAmount !== null && paymentAmount !== '') {
      const amount = Number(paymentAmount);
      if (!Number.isFinite(amount) || amount < 0) {
        return res.status(400).json({ success: false, message: 'Please provide a valid payment amount' });
      }
    }

    // Claim the request atomically, so a double tap or retry can't pay the user twice
    const purchaseRequest = await CollectorPurchaseRequest.findOneAndUpdate(
      { _id: requestId, collector: req.user._id, status: 'accepted' },
      { status: 'completed', completedAt: new Date() },
      { new: true }
    ).populate('userOffer');

    if (!purchaseRequest) {
      return res.status(404).json({
        success: false,
        message: 'Purchase request not found or not in accepted status'
      });
    }

    const offer = purchaseRequest.userOffer;
    const finalPayment = Number(paymentAmount) || purchaseRequest.proposedPrice || purchaseRequest.offeredPrice;

    purchaseRequest.finalPayment = finalPayment;
    await purchaseRequest.save();

    // Update the user offer status to sold
    offer.status = 'sold';
    await offer.save();

    // Pay the user (cash earned), as one atomic increment. Points use the admin's
    // per-kg rate for this waste type, like drop-offs; only kg counts towards points
    // and recycled weight (pieces, items and bags have no weight to convert).
    const User = require('../models/User');
    const isKg = (offer.quantity.unit || 'kg') === 'kg';
    const { pointsPerKg } = await getRewardRates();
    const kg = isKg ? offer.quantity.value : 0;
    const pointsEarned = Math.floor(kg * (pointsPerKg[offer.wasteType] || 0));
    await User.updateOne(
      { _id: offer.user },
      { $inc: { cashEarned: finalPayment, totalWasteDisposed: kg, points: pointsEarned } }
    );

    // Update collector's inventory
    const Collector = require('../models/Collector');
    const collector = await Collector.findById(req.user._id);
    
    if (!collector.inventory) {
      collector.inventory = {};
    }

    // Map waste types to inventory keys (handle case variations)
    const wasteTypeMap = {
      'e-waste': 'ewaste',
      'ewaste': 'ewaste',
      'plastic': 'plastic',
      'polythene': 'polythene',
      'glass': 'glass',
      'paper': 'paper',
      'metal': 'metal',
      'organic': 'organic'
    };

    const wasteType = offer.wasteType.toLowerCase().replace(/[^a-z]/g, '');
    const inventoryKey = wasteTypeMap[wasteType] || wasteType;

    if (collector.inventory[inventoryKey] !== undefined) {
      collector.inventory[inventoryKey] += offer.quantity.value;
    } else {
      collector.inventory[inventoryKey] = offer.quantity.value;
    }
    
    // Marketplace pickups are collections too — these counters previously only
    // tracked QR drop-offs, which understated collectors who buy from users.
    collector.totalWasteCollected = (collector.totalWasteCollected || 0) + kg;
    collector.totalTransactions = (collector.totalTransactions || 0) + 1;

    collector.markModified('inventory');
    await collector.save();

    await refreshPerformanceSafely(collector._id);


    const populatedRequest = await CollectorPurchaseRequest.findById(purchaseRequest._id)
      .populate('userOffer')
      .populate('user', 'name email phone cashEarned points')
      .lean();

    res.status(200).json({
      success: true,
      data: populatedRequest,
      message: `Waste pickup completed! User received LKR ${finalPayment} and ${pointsEarned} points.`,
      payment: {
        amount: finalPayment,
        pointsEarned
      }
    });
  } catch (error) {
    console.error('Error completing pickup:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Cancel a purchase request (before user responds)
exports.cancelUserPurchaseRequest = async (req, res) => {
  try {
    const { requestId } = req.params;

    const purchaseRequest = await CollectorPurchaseRequest.findOne({
      _id: requestId,
      collector: req.user._id,
      status: 'pending'
    });

    if (!purchaseRequest) {
      return res.status(404).json({
        success: false,
        message: 'Purchase request not found or cannot be cancelled'
      });
    }

    purchaseRequest.status = 'cancelled';
    await purchaseRequest.save();

    // Cancelling counts against the collector's completion rate
    await refreshPerformanceSafely(req.user._id);

    // Set offer back to available if no other pending requests
    const otherPendingRequests = await CollectorPurchaseRequest.countDocuments({
      userOffer: purchaseRequest.userOffer,
      status: 'pending'
    });

    if (otherPendingRequests === 0) {
      await UserWasteOffer.findByIdAndUpdate(purchaseRequest.userOffer, {
        status: 'available'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Purchase request cancelled successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Collector rates a vendor after completed sale
// @route   POST /api/collectors/rate-vendor
// @access  Private (Collector)
exports.rateVendor = async (req, res) => {
  try {
    const { purchaseId, score, comment } = req.body;

    if (!purchaseId || !score || score < 1 || score > 5) {
      return res.status(400).json({ success: false, message: 'Provide purchaseId and score (1–5)' });
    }

    const Rating = require('../models/Rating');
    const WastePurchase = require('../models/WastePurchase');
    const Vendor = require('../models/Vendor');

    const purchase = await WastePurchase.findOne({
      _id: purchaseId,
      collector: req.user._id,
      status: 'completed',
    });

    if (!purchase) {
      return res.status(404).json({ success: false, message: 'Completed purchase not found' });
    }

    if (purchase.collectorRated) {
      return res.status(400).json({ success: false, message: 'You have already rated this vendor for this sale' });
    }

    await Rating.create({
      rater: req.user._id,
      raterRole: 'collector',
      ratee: purchase.vendor,
      rateeRole: 'vendor',
      score,
      comment: comment?.trim() || '',
      relatedId: purchaseId,
    });

    purchase.collectorRated = true;
    await purchase.save();

    // Update vendor's average rating
    const ratings = await Rating.find({ ratee: purchase.vendor, rateeRole: 'vendor' });
    const avg = ratings.reduce((s, r) => s + r.score, 0) / ratings.length;
    await Vendor.findByIdAndUpdate(purchase.vendor, {
      averageRating: parseFloat(avg.toFixed(2)),
      ratingCount: ratings.length,
    });

    res.status(201).json({ success: true, message: 'Rating submitted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
