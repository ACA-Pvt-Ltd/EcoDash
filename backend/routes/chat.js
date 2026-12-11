const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const ChatMessage = require('../models/ChatMessage');
const { isRoomParticipant } = require('../services/chatAccess');
const { firebaseAdmin, createChatToken, addRoomMember } = require('../services/firebaseAdmin');

const CHAT_ROLES = ['user', 'collector', 'vendor'];

// Until FIREBASE_SERVICE_ACCOUNT is set the app falls back to the old, open
// chat; once it is set and database.rules.json is deployed, chat needs these.
const notConfigured = (res) => res.status(503).json({
  success: false,
  code: 'CHAT_AUTH_NOT_CONFIGURED',
  message: 'Chat sign-in is not configured on the server'
});

// POST /api/chat/firebase-token — Firebase custom token for the signed-in account
router.post('/firebase-token', protect, async (req, res) => {
  try {
    if (!CHAT_ROLES.includes(req.userRole)) {
      return res.status(403).json({ success: false, message: 'Chat is only available in the mobile app' });
    }
    if (!firebaseAdmin()) return notConfigured(res);
    const token = await createChatToken(req.userRole, req.user._id);
    res.json({ success: true, data: { token } });
  } catch (err) {
    console.error('Chat token failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not start chat' });
  }
});

// POST /api/chat/rooms/:roomId/join — allow the signed-in account into its deal's room
router.post('/rooms/:roomId/join', protect, async (req, res) => {
  try {
    const { roomId } = req.params;
    if (!CHAT_ROLES.includes(req.userRole) || !(await isRoomParticipant(roomId, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Not authorized to access this chat' });
    }
    if (!firebaseAdmin()) return notConfigured(res);
    await addRoomMember(roomId, req.userRole, req.user._id);
    res.json({ success: true });
  } catch (err) {
    console.error('Chat room join failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not open this chat' });
  }
});

// GET /api/chat/history/:roomId  — fetch last 100 messages for a room
// Room format: req_<requestId> (user/collector) | pur_<purchaseId> (collector/vendor)
router.get('/history/:roomId', protect, async (req, res) => {
  try {
    const { roomId } = req.params;
    const userId = String(req.user._id);
    const role = req.userRole;

    // Only the two accounts in the deal (or an admin) may read its history
    const authorized = (role === 'admin' || role === 'superadmin') || await isRoomParticipant(roomId, userId);

    if (!authorized) {
      return res.status(403).json({ success: false, message: 'Not authorized to access this chat' });
    }

    const messages = await ChatMessage.find({ roomId })
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();

    res.json({ success: true, data: messages });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load chat history' });
  }
});

module.exports = router;
