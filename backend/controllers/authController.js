const User = require('../models/User');
const Collector = require('../models/Collector');
const Vendor = require('../models/Vendor');
const Admin = require('../models/Admin');
const { generateToken } = require('../config/jwt');
const { generateUserQRCode } = require('../utils/helpers');
const crypto = require('crypto');
const { hashResetCode, MAX_FAILED_LOGINS, LOGIN_LOCK_MS } = require('../models/plugins/passwordReset');
const { normalizeEmail, emailInUse, passwordProblem } = require('../services/accountEmail');
const { sendPasswordResetEmail } = require('../utils/email');
const { resolveAdminAccess } = require('../services/adminAccess');
const { deleteProfilePhoto } = require('../middleware/upload');
const { updateProfileAndRespond } = require('../services/profileUpdate');

const MAX_RESET_ATTEMPTS = 5;

const getModelForRole = (role) => {
  switch (role) {
    case 'user':
      return User;
    case 'collector':
      return Collector;
    case 'vendor':
      return Vendor;
    case 'admin':
      return Admin;
    default:
      return null;
  }
};

// @desc    Register a new user/collector/vendor
// @route   POST /api/auth/register
// @access  Public
exports.register = async (req, res) => {
  try {
    const { name, password, phone, address, role, ...roleSpecificData } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!role || !['user', 'collector', 'vendor'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid role (user, collector, or vendor)'
      });
    }

    if (!email) {
      return res.status(400).json({ success: false, message: 'Please provide an email' });
    }

    const weakPassword = passwordProblem(password);
    if (weakPassword) {
      return res.status(400).json({ success: false, message: weakPassword });
    }

    // One email per app account, whichever role it was registered as
    if (await emailInUse(email)) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered'
      });
    }

    let account;
    let responseData;

    // Create account based on role
    if (role === 'user') {
      account = await User.create({
        name,
        email,
        password,
        phone,
        address
      });

      // Generate QR code for user
      const qrCode = await generateUserQRCode(account._id);
      account.qrCode = qrCode;
      await account.save();

      responseData = {
        _id: account._id,
        name: account.name,
        email: account.email,
        phone: account.phone,
        points: account.points,
        qrCode: account.qrCode,
        role: 'user'
      };
    } else if (role === 'collector') {
      const { acceptedWasteTypes, operatingHours, description, location } = roleSpecificData;
      
      account = await Collector.create({
        name,
        email,
        password,
        phone,
        address,
        acceptedWasteTypes: acceptedWasteTypes || ['Plastic', 'Paper', 'Glass', 'Metal'],
        operatingHours,
        description,
        location,
        isVerified: false // waits for an admin to verify it in the portal
      });

      responseData = {
        _id: account._id,
        name: account.name,
        email: account.email,
        phone: account.phone,
        totalWasteCollected: account.totalWasteCollected,
        acceptedWasteTypes: account.acceptedWasteTypes,
        isVerified: account.isVerified,
        role: 'collector'
      };
    } else if (role === 'vendor') {
      const { businessType, description, website, logo } = roleSpecificData;
      
      account = await Vendor.create({
        name,
        email,
        password,
        phone,
        address,
        businessType,
        description,
        website,
        logo,
        isVerified: false // waits for an admin to verify it in the portal
      });

      responseData = {
        _id: account._id,
        name: account.name,
        email: account.email,
        phone: account.phone,
        businessType: account.businessType,
        totalRewards: account.totalRewards,
        totalRedemptions: account.totalRedemptions,
        isVerified: account.isVerified,
        role: 'vendor'
      };
    }

    // Generate token
    const token = generateToken(account._id, role);

    res.status(201).json({
      success: true,
      data: responseData,
      token
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Register a new user (legacy endpoint - for backward compatibility)
// @route   POST /api/auth/register/user
// @access  Public
exports.registerUser = async (req, res) => {
  try {
    const { name, password, phone, address } = req.body;
    const email = normalizeEmail(req.body.email);

    const weakPassword = passwordProblem(password);
    if (weakPassword) {
      return res.status(400).json({ success: false, message: weakPassword });
    }

    // One email per app account, whichever role it was registered as
    if (!email || await emailInUse(email)) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      });
    }

    // Create user
    const user = await User.create({
      name,
      email,
      password,
      phone,
      address
    });

    // Generate QR code for user
    const qrCode = await generateUserQRCode(user._id);
    user.qrCode = qrCode;
    await user.save();

    // Generate token
    const token = generateToken(user._id, 'user');

    res.status(201).json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        points: user.points,
        qrCode: user.qrCode,
        role: 'user'
      },
      token
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Login user/collector/vendor/admin
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res) => {
  try {
    const { password, role } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!email || typeof password !== 'string' || !password || !role) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email, password, and role'
      });
    }

    // Find user based on role
    let user;
    let Model;
    
    switch (role) {
      case 'user':
        Model = User;
        break;
      case 'collector':
        Model = Collector;
        break;
      case 'vendor':
        Model = Vendor;
        break;
      case 'admin':
        Model = Admin;
        break;
      default:
        return res.status(400).json({
          success: false,
          message: 'Invalid role'
        });
    }

    user = await Model.findOne({ email }).select('+password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // Per-account lockout on top of the per-IP rate limit, which is weaker on
    // serverless (each instance counts separately)
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        success: false,
        message: `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.`
      });
    }

    // Check password
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      const locked = attempts >= MAX_FAILED_LOGINS;
      await Model.updateOne({ _id: user._id }, {
        $set: locked
          ? { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + LOGIN_LOCK_MS) }
          : { failedLoginAttempts: attempts }
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    if (user.failedLoginAttempts || user.lockedUntil) {
      await Model.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0 }, $unset: { lockedUntil: '' } });
    }

    // Check if account is active
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Please contact administrator'
      });
    }

    // Generate token
    const token = generateToken(user._id, role);

    // Prepare response data
    const userData = {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: role
    };

    // Profile photo (vendors keep theirs in `logo`)
    if (role !== 'admin') {
      userData.profileImage = (role === 'vendor' ? user.logo : user.profileImage) || null;
    }

    // Add role-specific data
    if (role === 'user') {
      userData.points = user.points;
      userData.cashEarned = user.cashEarned || 0;
      userData.qrCode = user.qrCode;
      userData.totalWasteDisposed = user.totalWasteDisposed;
    } else if (role === 'collector') {
      userData.totalWasteCollected = user.totalWasteCollected;
      userData.acceptedWasteTypes = user.acceptedWasteTypes;
      userData.isVerified = user.isVerified;
    } else if (role === 'vendor') {
      userData.totalRewards = user.totalRewards;
      userData.totalRedemptions = user.totalRedemptions;
      userData.isVerified = user.isVerified;
    } else if (role === 'admin') {
      const access = await resolveAdminAccess(user);
      userData.adminRole = access.role ? { _id: access.role._id, name: access.role.name, isExecutive: access.role.isExecutive } : null;
      userData.permissions = access.permissions;
    }

    res.status(200).json({
      success: true,
      data: userData,
      token
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get current logged in user
// @route   GET /api/auth/me
// @access  Private
exports.getMe = async (req, res) => {
  try {
    res.status(200).json({
      success: true,
      data: req.user
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/update-profile
// @access  Private
exports.updateProfile = async (req, res) => {
  const Model = getModelForRole(req.userRole === 'superadmin' ? 'admin' : req.userRole);
  if (!Model) return res.status(400).json({ success: false, message: 'Invalid role' });
  const fields = req.userRole === 'user' ? ['name', 'phone', 'address'] : ['name', 'phone'];
  return updateProfileAndRespond(res, Model, req.user._id, req.body, fields);
};

// @desc    Change password
// @route   PUT /api/auth/change-password
// @access  Private
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide current and new password'
      });
    }

    const weakPassword = passwordProblem(newPassword);
    if (weakPassword) {
      return res.status(400).json({
        success: false,
        message: weakPassword
      });
    }

    if (newPassword === currentPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password'
      });
    }

    let Model;
    switch (req.userRole) {
      case 'user':
        Model = User;
        break;
      case 'collector':
        Model = Collector;
        break;
      case 'vendor':
        Model = Vendor;
        break;
      case 'admin':
        Model = Admin;
        break;
    }

    const user = await Model.findById(req.user._id).select('+password');

    // Check current password
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      // 400, not 401: the mobile app signs the user out on any 401
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    // Set new password
    user.password = newPassword;
    // Signs out every other session: tokens issued before this are rejected by
    // protect. Back-dated 1s because JWT iat is whole seconds (see resetPassword).
    user.passwordChangedAt = new Date(Date.now() - 1000);
    // Skip full-document validation so older profiles with missing required
    // fields can still change it; the only changed field is checked above
    await user.save({ validateBeforeSave: false });

    // A fresh token keeps this device signed in
    res.status(200).json({
      success: true,
      message: 'Password changed successfully',
      token: generateToken(user._id, req.userRole)
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Request a password reset code by email
// @route   POST /api/auth/forgot-password
// @access  Public
exports.forgotPassword = async (req, res) => {
  try {
    const { role } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!email || !role) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and role'
      });
    }

    const Model = getModelForRole(role);
    if (!Model) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role'
      });
    }

    const account = await Model.findOne({ email });

    if (account && account.isActive) {
      const code = account.createPasswordResetCode();
      await account.save({ validateBeforeSave: false });

      try {
        await sendPasswordResetEmail({ to: account.email, name: account.name, code });
      } catch (emailError) {
        console.error('Password reset email failed:', emailError.message);
        account.clearPasswordReset();
        await account.save({ validateBeforeSave: false });
      }
    }

    // Same response whether or not the account exists, so emails can't be enumerated
    res.status(200).json({
      success: true,
      message: 'If an account exists for that email, a reset code has been sent.'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Reset password with the emailed code
// @route   POST /api/auth/reset-password
// @access  Public
exports.resetPassword = async (req, res) => {
  try {
    const { role, code, newPassword } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!email || !role || !code || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email, role, code, and new password'
      });
    }

    const weakPassword = passwordProblem(newPassword);
    if (weakPassword) {
      return res.status(400).json({
        success: false,
        message: weakPassword
      });
    }

    const Model = getModelForRole(role);
    if (!Model) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role'
      });
    }

    // 400 rather than 401: the mobile client clears stored auth on any 401
    const invalid = () => res.status(400).json({
      success: false,
      message: 'Invalid or expired code'
    });

    const account = await Model.findOne({ email })
      .select('+resetPasswordCode');

    if (
      !account ||
      !account.resetPasswordCode ||
      !account.resetPasswordExpire ||
      account.resetPasswordExpire.getTime() < Date.now() ||
      account.resetPasswordAttempts >= MAX_RESET_ATTEMPTS
    ) {
      return invalid();
    }

    const expected = Buffer.from(account.resetPasswordCode, 'hex');
    const received = Buffer.from(hashResetCode(String(code).trim()), 'hex');

    if (!crypto.timingSafeEqual(expected, received)) {
      account.resetPasswordAttempts += 1;
      await account.save({ validateBeforeSave: false });
      return invalid();
    }

    account.password = newPassword;
    // Back-dated 1s because JWT iat is whole seconds: a login right after the
    // reset would otherwise have iat < passwordChangedAt and be rejected by protect
    account.passwordChangedAt = new Date(Date.now() - 1000);
    account.clearPasswordReset();
    // A reset also lifts a sign-in lockout
    account.failedLoginAttempts = 0;
    account.lockedUntil = undefined;
    // Skip full-document validation so accounts with incomplete legacy profiles
    // can still reset; the only changed field (password) is checked above
    await account.save({ validateBeforeSave: false });

    res.status(200).json({
      success: true,
      message: 'Password reset successfully. Please log in.'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Vendors keep their picture in `logo`; users and collectors in `profileImage`
const PHOTO_FIELD = { user: 'profileImage', collector: 'profileImage', vendor: 'logo' };

// @desc    Upload or replace the signed-in account's profile photo (Cloudinary)
// @route   PUT /api/auth/profile-photo   (multipart, field "photo")
// @access  Private (user, collector, vendor)
exports.setProfilePhoto = async (req, res) => {
  try {
    const field = PHOTO_FIELD[req.userRole];
    if (!field) {
      if (req.file) await deleteProfilePhoto(req.file.path);
      return res.status(400).json({ success: false, message: 'Profile photos are only available in the mobile app' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please choose a photo to upload' });
    }

    const Model = getModelForRole(req.userRole);
    const previous = req.user[field];
    // updateOne skips full validation, so older profiles with missing details can still update
    await Model.updateOne({ _id: req.user._id }, { $set: { [field]: req.file.path } });
    if (previous && previous !== req.file.path) await deleteProfilePhoto(previous);

    res.status(200).json({ success: true, data: { profileImage: req.file.path }, message: 'Profile photo updated' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Remove the signed-in account's profile photo
// @route   DELETE /api/auth/profile-photo
// @access  Private (user, collector, vendor)
exports.removeProfilePhoto = async (req, res) => {
  try {
    const field = PHOTO_FIELD[req.userRole];
    if (!field) {
      return res.status(400).json({ success: false, message: 'Profile photos are only available in the mobile app' });
    }
    const previous = req.user[field];
    await getModelForRole(req.userRole).updateOne({ _id: req.user._id }, { $set: { [field]: null } });
    if (previous) await deleteProfilePhoto(previous);

    res.status(200).json({ success: true, data: { profileImage: null }, message: 'Profile photo removed' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
