import React from 'react';
import {StyleSheet, StyleProp, ViewStyle} from 'react-native';
import MapViewComponent, {Marker, PROVIDER_GOOGLE, Region} from 'react-native-maps';
import type {MapViewProps as RNMapViewProps} from 'react-native-maps';
import {num, isValidCoord} from '../utils/coords';

// Default region: Kampala, Uganda
const KAMPALA_REGION: Region = {
  latitude: 0.3476,
  longitude: 32.5825,
  latitudeDelta: 0.15,
  longitudeDelta: 0.15,
};

interface MapViewProps {
  initialRegion?: Region;
  style?: StyleProp<ViewStyle>;
  markers?: Array<{
    id: string;
    latitude: number;
    longitude: number;
    title?: string;
    description?: string;
  }>;
  onRegionChange?: (region: Region) => void;
  followsUserLocation?: boolean;
  showsUserLocation?: boolean;
  children?: React.ReactNode;
}

const MapView = React.forwardRef<MapViewComponent, MapViewProps>(({
  initialRegion,
  style,
  markers = [],
  onRegionChange,
  followsUserLocation,
  showsUserLocation = true,
  children,
}, ref) => {
  // Coerce the region to numbers — react-native-maps crashes natively if any
  // coordinate arrives as a string (e.g. API DECIMAL fields).
  const safeRegion: Region = initialRegion
    ? {
        latitude: num(initialRegion.latitude, KAMPALA_REGION.latitude),
        longitude: num(initialRegion.longitude, KAMPALA_REGION.longitude),
        latitudeDelta: num(initialRegion.latitudeDelta, KAMPALA_REGION.latitudeDelta),
        longitudeDelta: num(initialRegion.longitudeDelta, KAMPALA_REGION.longitudeDelta),
      }
    : KAMPALA_REGION;

  return (
    <MapViewComponent
      ref={ref}
      provider={PROVIDER_GOOGLE}
      style={[styles.map, style]}
      initialRegion={safeRegion}
      onRegionChangeComplete={onRegionChange}
      showsUserLocation={showsUserLocation}
      followsUserLocation={followsUserLocation}
      showsMyLocationButton>
      {markers
        .filter(marker => isValidCoord(marker.latitude, marker.longitude))
        .map(marker => (
          <Marker
            key={marker.id}
            coordinate={{
              latitude: num(marker.latitude),
              longitude: num(marker.longitude),
            }}
            title={marker.title}
            description={marker.description}
          />
        ))}
      {children}
    </MapViewComponent>
  );
});

const styles = StyleSheet.create({
  map: {
    ...StyleSheet.absoluteFillObject,
  },
});

export default MapView;
