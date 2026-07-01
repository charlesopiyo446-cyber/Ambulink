import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Marker} from 'react-native-maps';
import {COLORS, FONTS} from '../utils/constants';
import {num, isValidCoord} from '../utils/coords';

interface ClientMarkerProps {
  latitude: number;
  longitude: number;
  /** Marker tap title (e.g. "Your Location", "Patient Location"). */
  title?: string;
  /** Optional always-visible label shown on a pill beneath the figure. */
  label?: string;
}

/**
 * Live map marker for a CLIENT / patient — a human figure placed exactly on the
 * client's real-time GPS coordinate. Companion to AmbulanceMarker (the vehicle),
 * so on every live map the client reads as a person and the ambulance as a
 * vehicle. Skips rendering on invalid coordinates to avoid a native crash.
 */
const ClientMarker: React.FC<ClientMarkerProps> = ({
  latitude,
  longitude,
  title = 'Client',
  label,
}) => {
  if (!isValidCoord(latitude, longitude)) {
    return null;
  }

  return (
    <Marker
      coordinate={{latitude: num(latitude), longitude: num(longitude)}}
      anchor={{x: 0.5, y: label ? 0.33 : 0.5}}
      title={title}>
      <View style={styles.wrapper}>
        <View style={styles.badge}>
          <Text style={styles.icon}>🧍</Text>
        </View>
        {!!label && (
          <View style={styles.pill}>
            <Text style={styles.pillText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        )}
      </View>
    </Marker>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
  },
  badge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.emergency,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    elevation: 4,
  },
  icon: {
    fontSize: 20,
  },
  pill: {
    marginTop: 2,
    backgroundColor: '#111827',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#fff',
    maxWidth: 120,
  },
  pillText: {
    color: '#fff',
    fontSize: 10,
    fontFamily: FONTS.bold,
  },
});

export default ClientMarker;
