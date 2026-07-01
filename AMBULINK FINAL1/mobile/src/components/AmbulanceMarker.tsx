import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Marker} from 'react-native-maps';
import {COLORS, FONTS} from '../utils/constants';
import {num, isValidCoord} from '../utils/coords';

interface AmbulanceMarkerProps {
  ambulanceId: number;
  latitude: number;
  longitude: number;
  heading?: number;
  status: string;
  plateNumber?: string;
  incident?: boolean;
  incidentSeverity?: string;
}

const AmbulanceMarker: React.FC<AmbulanceMarkerProps> = ({
  ambulanceId,
  latitude,
  longitude,
  heading = 0,
  status,
  plateNumber,
  incident = false,
  incidentSeverity,
}) => {
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'available':
        return COLORS.available;
      case 'en_route':
        return COLORS.enRoute;
      case 'transporting':
        return COLORS.transporting;
      default:
        return COLORS.offline;
    }
  };

  // Skip rendering if coordinates are missing/invalid — avoids a native crash.
  if (!isValidCoord(latitude, longitude)) {
    return null;
  }

  const plateLabel = plateNumber || `#${ambulanceId}`;
  // A unit with an open high/critical incident is impaired / out of service — show it
  // RED with a warning badge regardless of its operational status, so the fleet manager
  // sees at a glance which units are down (these are also excluded from dispatch).
  const markerColor = incident ? COLORS.danger : getStatusColor(status);

  return (
    <Marker
      coordinate={{latitude: num(latitude), longitude: num(longitude)}}
      // Anchor on the vehicle (top portion), not the whole view, so the
      // ambulance sits exactly on the GPS point and the plate pill hangs below.
      anchor={{x: 0.5, y: 0.33}}
      title={incident ? `${plateLabel} — INCIDENT (${incidentSeverity || 'critical'})` : plateLabel}
      description={incident ? 'Out of service — open incident' : status}>
      <View style={styles.wrapper}>
        <View style={[styles.marker, {backgroundColor: markerColor}]}>
          <Text style={styles.icon}>{incident ? '⚠️' : '🚑'}</Text>
        </View>
        {/* Number plate shown directly on the map so the fleet manager can
            identify each deployed ambulance at a glance. */}
        <View style={[styles.platePill, incident && styles.platePillIncident]}>
          <Text style={styles.plateText} numberOfLines={1}>
            {incident ? `⚠ ${plateLabel}` : plateLabel}
          </Text>
        </View>
      </View>
    </Marker>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
  },
  marker: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    elevation: 4,
  },
  icon: {
    fontSize: 20,
  },
  platePill: {
    marginTop: 2,
    backgroundColor: '#111827',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#fff',
    maxWidth: 120,
  },
  platePillIncident: {
    backgroundColor: COLORS.danger,
  },
  plateText: {
    color: '#fff',
    fontSize: 10,
    fontFamily: FONTS.bold,
  },
});

export default AmbulanceMarker;
