const formatTimestamp = (date) => {
  return new Date(date).toISOString();
};

const addHours = (date, hours) => {
  const result = new Date(date);
  result.setHours(result.getHours() + hours);
  return result;
};

const addMinutes = (date, minutes) => {
  const result = new Date(date);
  result.setMinutes(result.getMinutes() + minutes);
  return result;
};

const diffInSeconds = (date1, date2) => {
  return Math.floor((new Date(date2) - new Date(date1)) / 1000);
};

const isExpired = (expiryDate) => {
  return new Date() > new Date(expiryDate);
};

module.exports = {
  formatTimestamp,
  addHours,
  addMinutes,
  diffInSeconds,
  isExpired,
};
