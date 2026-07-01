export const validatePhone = (phone: string): boolean => {
  // Accept +256XXXXXXXXX (international) or 0XXXXXXXXX (local Uganda)
  return /^\+256[0-9]{9}$/.test(phone) || /^0[0-9]{9}$/.test(phone);
};

// Normalize any Uganda phone to +256XXXXXXXXX before sending to backend
export const normalizePhone = (phone: string): string => {
  const trimmed = phone.trim();
  if (/^0[0-9]{9}$/.test(trimmed)) {
    return '+256' + trimmed.slice(1);
  }
  return trimmed;
};

export const validatePassword = (password: string): { isValid: boolean; message: string } => {
  if (password.length < 8) {
    return { isValid: false, message: 'Password must be at least 8 characters long' };
  }

  if (!/[A-Z]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one uppercase letter' };
  }

  if (!/[a-z]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one lowercase letter' };
  }

  if (!/[0-9]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one number' };
  }

  return { isValid: true, message: 'Password is strong' };
};

export const validateCoordinates = (lat: number, lng: number): boolean => {
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
};

export const validateOTP = (otp: string): boolean => {
  return /^[0-9]{6}$/.test(otp);
};
