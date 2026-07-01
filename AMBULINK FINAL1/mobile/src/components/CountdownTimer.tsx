import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, Animated} from 'react-native';
import {COLORS, FONTS} from '../utils/constants';

interface CountdownTimerProps {
  durationSeconds: number;
  onExpire: () => void;
}

const CountdownTimer: React.FC<CountdownTimerProps> = ({durationSeconds, onExpire}) => {
  const [remaining, setRemaining] = useState(durationSeconds);
  const onExpireRef = useRef(onExpire);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseStarted = useRef(false);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (remaining <= 30 && !pulseStarted.current) {
      pulseStarted.current = true;
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {toValue: 1.12, duration: 400, useNativeDriver: true}),
          Animated.timing(pulseAnim, {toValue: 1, duration: 400, useNativeDriver: true}),
        ])
      ).start();
    }
  }, [remaining, pulseAnim]);

  useEffect(() => {
    if (remaining <= 0) {
      onExpireRef.current();
      return;
    }
    const timer = setTimeout(() => setRemaining(r => r - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const timeLabel = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const urgent = remaining <= 30;

  return (
    <Animated.View
      style={[styles.container, urgent && styles.urgent, {transform: [{scale: pulseAnim}]}]}>
      <Text style={[styles.label, urgent && styles.urgentLabel]}>Time to Accept</Text>
      <Text style={[styles.time, urgent && styles.urgentTime]}>{timeLabel}</Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 50,
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  urgent: {
    backgroundColor: COLORS.danger,
  },
  label: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  urgentLabel: {
    color: 'rgba(255,255,255,0.8)',
  },
  time: {
    fontSize: 32,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: 2,
  },
  urgentTime: {
    color: '#fff',
  },
});

export default CountdownTimer;
