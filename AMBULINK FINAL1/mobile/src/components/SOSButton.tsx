import React, {useState, useRef} from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  Animated,
  View,
} from 'react-native';
import {COLORS, FONTS, SIZES} from '../utils/constants';

interface SOSButtonProps {
  onPress: () => void;
  disabled?: boolean;
}

const SOSButton: React.FC<SOSButtonProps> = ({onPress, disabled = false}) => {
  const [pressing, setPressing] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    setPressing(true);
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 0.95,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.1,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ])
      ),
    ]).start();
  };

  const handlePressOut = () => {
    setPressing(false);
    pulseAnim.stopAnimation();
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleLongPress = () => {
    if (!disabled) {
      onPress();
    }
  };

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.pulseCircle,
          {
            transform: [{scale: pulseAnim}],
            opacity: pressing ? 0.3 : 0,
          },
        ]}
      />
      <TouchableOpacity
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onLongPress={handleLongPress}
        delayLongPress={2000}
        disabled={disabled}
        activeOpacity={0.8}>
        <Animated.View
          style={[
            styles.button,
            {
              transform: [{scale: scaleAnim}],
              opacity: disabled ? 0.5 : 1,
            },
          ]}>
          <Text style={styles.buttonText}>Get{'\n'}Ambulance</Text>
          <Text style={styles.subText}>Press & Hold</Text>
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseCircle: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: COLORS.emergency,
  },
  button: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: COLORS.emergency,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: COLORS.emergency,
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  buttonText: {
    fontSize: 26,
    fontFamily: FONTS.bold,
    color: '#fff',
    letterSpacing: 1,
    textAlign: 'center',
    lineHeight: 30,
  },
  subText: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#fff',
    marginTop: SIZES.padding / 2,
  },
});

export default SOSButton;
