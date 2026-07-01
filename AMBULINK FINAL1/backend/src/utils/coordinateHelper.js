const validateCoordinates = (lat, lng) => {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lng);
  
  if (isNaN(latitude) || isNaN(longitude)) {
    return false;
  }
  
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
};

const toRadians = (degrees) => {
  return degrees * (Math.PI / 180);
};

const toDegrees = (radians) => {
  return radians * (180 / Math.PI);
};

const formatCoordinate = (lat, lng, precision = 7) => {
  return {
    lat: parseFloat(parseFloat(lat).toFixed(precision)),
    lng: parseFloat(parseFloat(lng).toFixed(precision)),
  };
};

module.exports = {
  validateCoordinates,
  toRadians,
  toDegrees,
  formatCoordinate,
};
