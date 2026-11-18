const express = require('express');
const router = express.Router();
const {
  getDashboard,
  createReward,
  getMyRewards,
  updateReward,
  deleteReward,
  getRedemptions,
  verifyRedemption,
  getAnalytics,
  updateProfile,
  getOffers,
  purchaseWaste,
  getPurchases,
  cancelPurchase,
  getVendorInventory,
  getPricing,
  updatePricing
} = require('../controllers/vendorController');
const { protect, authorize, requireVerified } = require('../middleware/auth');

// All routes are protected and only for vendors
router.use(protect);
router.use(authorize('vendor'));

// Dashboard
router.get('/dashboard', getDashboard);

// Rewards (for users)
// Creating rewards, verifying redemptions and buying need an admin-verified vendor
router.post('/rewards', requireVerified, createReward);
router.get('/rewards', getMyRewards);
router.put('/rewards/:id', requireVerified, updateReward);
router.delete('/rewards/:id', deleteReward);

// Redemptions
router.get('/redemptions', getRedemptions);
router.post('/redemptions/:code/verify', requireVerified, verifyRedemption);

// Analytics
router.get('/analytics', getAnalytics);

// Profile
router.put('/profile', updateProfile);

// Marketplace - Buy waste from collectors
router.get('/offers', getOffers); // Browse available waste offers from collectors
router.post('/purchase', requireVerified, purchaseWaste); // Create purchase request
router.get('/purchases', getPurchases); // View purchase requests and history
router.put('/purchases/:id/cancel', cancelPurchase); // Cancel purchase request
router.get('/inventory', getVendorInventory); // View purchased waste inventory

// Pricing
router.get('/pricing', getPricing);
router.put('/pricing', updatePricing);

module.exports = router;
