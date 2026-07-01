import React from 'react';
import {View, ActivityIndicator, StyleSheet, Modal} from 'react-native';
import {COLORS} from '../utils/constants';

interface LoadingSpinnerProps {
  fullScreen?: boolean;
  size?: 'small' | 'large';
  color?: string;
}

const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  fullScreen = false,
  size = 'large',
  color = COLORS.primary,
}) => {
  if (fullScreen) {
    return (
      <Modal transparent visible animationType="fade">
        <View style={styles.fullScreenContainer}>
          <View style={styles.spinnerBox}>
            <ActivityIndicator size={size} color={color} />
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <View style={styles.container}>
      <ActivityIndicator size={size} color={color} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  spinnerBox: {
    backgroundColor: '#fff',
    padding: 30,
    borderRadius: 10,
  },
});

export default LoadingSpinner;
