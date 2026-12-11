const CollectorPurchaseRequest = require('../models/CollectorPurchaseRequest');
const WastePurchase = require('../models/WastePurchase');

/**
 * Chat rooms belong to one deal:
 *   req_<CollectorPurchaseRequest id>  user ↔ collector
 *   pur_<WastePurchase id>             collector ↔ vendor
 * Returns true only for the two accounts in that deal. Used by the chat
 * history route, the Socket.IO handler and the Firebase room-join route.
 */
async function isRoomParticipant(roomId, userId) {
  if (typeof roomId !== 'string') return false;
  const match = /^(req|pur)_([a-f\d]{24})$/i.exec(roomId);
  if (!match) return false;

  const [, kind, dealId] = match;
  const deal = kind === 'req'
    ? await CollectorPurchaseRequest.findById(dealId).select('user collector').lean()
    : await WastePurchase.findById(dealId).select('vendor collector').lean();
  if (!deal) return false;

  const participants = kind === 'req' ? [deal.user, deal.collector] : [deal.vendor, deal.collector];
  return participants.some((id) => id && String(id) === String(userId));
}

module.exports = { isRoomParticipant };
