const authService = require('../services/user/authService');
const userService = require('../services/user/userService');
const otpService = require('../services/user/otpService');
const { success, error } = require('../utils/responseFormatter');
const { AuthenticationError } = require('../utils/errorClasses');
const logger = require('../config/logger');

const register = async (req, res, next) => {
  try {
    const {
      phone, password, fullName, privacyConsent,
      nationalId, age, sex, location,
      bloodGroup, allergies, chronicConditions,
      emergencyContactName, emergencyContactPhone,
    } = req.body;

    const user = await userService.createUser({
      phone,
      password,
      fullName,
      // Public self-registration is ALWAYS a client. Force it here (defence in
      // depth) so no request body can self-assign a privileged role, regardless
      // of route-validator configuration. Staff are created via the admin-only
      // /users/staff endpoint instead.
      role: 'client',
      tenantId: null,
      privacyConsent,
      nationalId,
      age,
      sex,
      location,
      bloodGroup,
      allergies,
      chronicConditions,
      emergencyContactName,
      emergencyContactPhone,
    });

    logger.info('User registered', { userId: user.userId, phone, otpRequired: user.otpRequired });

    return res.status(201).json(success({
      userId: user.userId,
      phone: user.phone,
      otpRequired: user.otpRequired,
      verified: user.verified,
      message: user.otpRequired
        ? 'OTP sent to your phone'
        : 'Registration successful. You can now log in.',
      ...(user._devOtp && { _devOtp: user._devOtp }),
    }, 'Registration successful', 201));
  } catch (err) {
    next(err);
  }
};

const login = async (req, res, next) => {
  try {
    const { phone, password } = req.body;
    const ipAddress = req.ip;

    const result = await authService.login(phone, password, ipAddress);

    return res.json(success(result, 'Login successful'));
  } catch (err) {
    next(err);
  }
};

const verifyOTP = async (req, res, next) => {
  try {
    const { userId, otp } = req.body;

    const otpResult = await otpService.verifyOTP(userId, otp);
    if (!otpResult.valid) {
      throw new AuthenticationError(`OTP verification failed: ${otpResult.reason}`);
    }

    logger.info('User verified', { userId });

    return res.json(success({ verified: true }, 'Account verified successfully'));
  } catch (err) {
    next(err);
  }
};

const refreshToken = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    const result = await authService.refreshAccessToken(refreshToken);

    return res.json(success(result, 'Token refreshed'));
  } catch (err) {
    next(err);
  }
};

const logout = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const { refreshToken } = req.body;
    const ipAddress = req.ip;

    await authService.logout(userId, refreshToken, ipAddress);

    return res.json(success(null, 'Logged out successfully'));
  } catch (err) {
    next(err);
  }
};

const resendOTP = async (req, res, next) => {
  try {
    const { phone } = req.body;

    await otpService.generateOTP(phone);

    return res.json(success(null, 'OTP resent successfully'));
  } catch (err) {
    next(err);
  }
};

module.exports = {
  register,
  login,
  verifyOTP,
  refreshToken,
  logout,
  resendOTP,
};
