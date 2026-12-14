const express = require('express');
const router = express.Router();
const {
  getDashboard,
  verifyDropoff,
  getTransactions,
  getReports,
  updateProfile,
  getInventory,
  getVendors,
  getUserByQR,
  createOffer,
  getOffers,
  updateOffer,
  deleteOffer,
  getPurchaseRequests,
  acceptPurchaseRequest,
  rejectPurchaseRequest,
  counterOffer,
  completePurchase,
  browseUserOffers,
  createUserPurchaseRequest,
  getMyUserPurchaseRequests,
  completeUserWastePickup,
  cancelUserPurchaseRequest,
  rateVendor
} = require('../controllers/collectorController');
const { protect, authorize, requireVerified } = require('../middleware/auth');
const { offerMediaUpload } = require('../middleware/upload');
const { offerUploadSignature } = require('../services/offerMedia');

// All routes are protected and only for collectors
router.use(protect);
router.use(authorize('collector'));

router.get('/dashboard', getDashboard);
// Anything that awards points/cash or moves stock needs an admin-verified collector
router.post('/verify-qr', requireVerified, getUserByQR); // Look up user by QR code
router.post('/verify-dropoff', requireVerified, verifyDropoff);
router.post('/record-collection', requireVerified, verifyDropoff); // Alias for frontend compatibility
router.get('/transactions', getTransactions);
router.get('/reports', getReports);
router.get('/inventory', getInventory);
router.get('/vendors', getVendors);
router.put('/profile', updateProfile);

// Waste Offers (Collector to Vendor)
router.post('/offers/media-signature', requireVerified, offerUploadSignature);
router.post('/offers', requireVerified, offerMediaUpload, createOffer);
router.get('/offers', getOffers);
router.put('/offers/:id', requireVerified, updateOffer);
router.delete('/offers/:id', deleteOffer);

// Purchase Requests (Vendor to Collector)
router.get('/purchase-requests', getPurchaseRequests);
router.put('/purchase-requests/:id/accept', requireVerified, acceptPurchaseRequest);
router.put('/purchase-requests/:id/reject', rejectPurchaseRequest);
router.put('/purchase-requests/:id/counter', requireVerified, counterOffer);
router.put('/purchase-requests/:id/complete', requireVerified, completePurchase);

// User-to-Collector marketplace (Collector browses and buys from users)
router.get('/user-offers', browseUserOffers);
router.post('/user-offers/:offerId/request', requireVerified, createUserPurchaseRequest);
router.get('/user-purchase-requests', getMyUserPurchaseRequests);
router.put('/user-purchase-requests/:requestId/complete', requireVerified, completeUserWastePickup);
router.delete('/user-purchase-requests/:requestId', cancelUserPurchaseRequest);
router.post('/rate-vendor', rateVendor);

module.exports = router;
