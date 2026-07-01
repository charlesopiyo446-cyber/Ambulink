const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { v4: uuidv4 } = require('uuid');

const generateAccessToken = (userId, role, tenantId = null) => {
  return jwt.sign(
    {
      userId,
      role,
      tenantId,
      type: 'access',
    },
    config.jwt.privateKey,
    {
      algorithm: 'RS256',
      expiresIn: config.jwt.accessExpiry,
      issuer: config.jwt.issuer,
      jwtid: uuidv4(),
    }
  );
};

const generateRefreshToken = (userId) => {
  return jwt.sign(
    {
      userId,
      type: 'refresh',
    },
    config.jwt.privateKey,
    {
      algorithm: 'RS256',
      expiresIn: config.jwt.refreshExpiry,
      issuer: config.jwt.issuer,
      jwtid: uuidv4(),
    }
  );
};

const verifyToken = (token, type = 'access') => {
  try {
    const decoded = jwt.verify(token, config.jwt.publicKey, {
      algorithms: ['RS256'],
      issuer: config.jwt.issuer,
    });

    if (decoded.type !== type) {
      throw new Error('Invalid token type');
    }

    return decoded;
  } catch (error) {
    throw error;
  }
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyToken,
};
