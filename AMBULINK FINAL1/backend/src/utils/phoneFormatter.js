const formatPhone = (phone) => {
  let cleaned = phone.replace(/\D/g, '');
  
  if (cleaned.startsWith('256')) {
    return `+${cleaned}`;
  }
  
  if (cleaned.startsWith('0')) {
    return `+256${cleaned.substring(1)}`;
  }
  
  if (cleaned.length === 9) {
    return `+256${cleaned}`;
  }
  
  return `+${cleaned}`;
};

const validateUgandaPhone = (phone) => {
  const formatted = formatPhone(phone);
  const regex = /^\+256[37]\d{8}$/;
  return regex.test(formatted);
};

module.exports = {
  formatPhone,
  validateUgandaPhone,
};
