const User = require('../models/User');
const Collector = require('../models/Collector');
const Vendor = require('../models/Vendor');

/**
 * Emails arrive from request bodies, so anything that isn't a plain string
 * (e.g. {"$ne": null}, which would otherwise reach a Mongo query as an
 * operator) becomes '' and simply matches nothing.
 */
const normalizeEmail = (email) => (typeof email === 'string' ? email.toLowerCase().trim() : '');

/**
 * True if a user, collector or vendor account already uses this email. App
 * accounts share one email space; admin (staff) accounts are separate, so an
 * admin can also have a household account.
 */
async function emailInUse(email) {
  if (!email) return false;
  const found = await Promise.all([User, Collector, Vendor].map((Model) => Model.exists({ email })));
  return found.some(Boolean);
}

const MIN_PASSWORD_LENGTH = 8;

/** Error message for a new password that's too weak, or null when it's acceptable. */
const passwordProblem = (password) =>
  typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH
    ? `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
    : null;

module.exports = { normalizeEmail, emailInUse, passwordProblem, MIN_PASSWORD_LENGTH };
