/**
 * One-off: mark today's collectors and vendors as verified.
 *
 * Self-registered collectors and vendors now wait for an admin to verify them
 * before they can record collections, buy or sell (middleware/auth.js
 * requireVerified). Vendors were always created unverified, so without this
 * every existing vendor would be blocked the moment the change is deployed.
 * Run it once at deploy time; new sign-ups after that go through approval.
 *
 * Usage:
 *   node verify-existing-accounts.js            # dry run: shows who would change
 *   node verify-existing-accounts.js --apply    # actually verify them
 */

require('dotenv').config();
const mongoose = require('mongoose');
const Collector = require('./models/Collector');
const Vendor = require('./models/Vendor');

async function run() {
  if (!process.env.MONGODB_URI) {
    console.error('❌ MONGODB_URI must be set.');
    process.exit(1);
  }
  const apply = process.argv.includes('--apply');

  await mongoose.connect(process.env.MONGODB_URI);
  const filter = { isVerified: { $ne: true }, deletedAt: null };

  for (const [label, Model] of [['collectors', Collector], ['vendors', Vendor]]) {
    const pending = await Model.find(filter).select('name email createdAt').lean();
    console.log(`\n${pending.length} unverified ${label}:`);
    pending.forEach((a) => console.log(`  · ${a.name} <${a.email}> (joined ${a.createdAt?.toISOString().slice(0, 10)})`));
    if (apply && pending.length) {
      const { modifiedCount } = await Model.updateMany(filter, { $set: { isVerified: true } });
      console.log(`  ✅ verified ${modifiedCount} ${label}`);
    }
  }

  if (!apply) console.log('\nDry run only. Re-run with --apply to verify them.');
  await mongoose.disconnect();
}

run().catch((error) => {
  console.error('❌ Failed:', error.message);
  process.exit(1);
});
