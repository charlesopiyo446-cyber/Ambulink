const { GPS_DISPLAY_ACCURACY_MAX_M, GPS_SPEED_THRESHOLD_KMH } = require('../../config/constants');
const { validateCoordinates: coordValidate } = require('../../utils/coordinateHelper');

const validateAccuracy = (accuracy_m) => {
  // Accept 0 (device reports "unknown accuracy") up to the DISPLAY ceiling. A coarse
  // Wi-Fi/cell fix is still a usable approximate position for the fleet map — far
  // better than dropping the ping and leaving a deployed unit with no pin at all.
  // Only reject clearly bad (negative) or wildly coarse (> ceiling) fixes. Dispatch
  // stays strict via its own staleness checks, so loosening display does not weaken
  // dispatch. See GPS_DISPLAY_ACCURACY_MAX_M in constants.
  return accuracy_m >= 0 && accuracy_m <= GPS_DISPLAY_ACCURACY_MAX_M;
};

const validateSpeed = (speed_kmh) => {
  return speed_kmh >= 0 && speed_kmh < GPS_SPEED_THRESHOLD_KMH;
};

const validateCoordinates = (lat, lng) => {
  return coordValidate(lat, lng);
};

module.exports = {
  validateAccuracy,
  validateSpeed,
  validateCoordinates,
};
