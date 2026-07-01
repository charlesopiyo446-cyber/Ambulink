import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import {COLORS, FONTS, SIZES} from '../utils/constants';

interface FilterControlsProps {
  filters: {
    status?: string;
    type?: string;
  };
  onFilterChange: (filters: any) => void;
}

const FilterControls: React.FC<FilterControlsProps> = ({
  filters,
  onFilterChange,
}) => {
  const statuses = ['all', 'pending', 'in_progress', 'completed', 'cancelled'];
  const types = ['all', 'emergency', 'non_emergency'];

  return (
    <View style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.label}>Status:</Text>
        <View style={styles.options}>
          {statuses.map(status => (
            <TouchableOpacity
              key={status}
              style={[
                styles.option,
                filters.status === status && styles.optionActive,
              ]}
              onPress={() =>
                onFilterChange({
                  ...filters,
                  status: status === 'all' ? undefined : status,
                })
              }>
              <Text
                style={[
                  styles.optionText,
                  filters.status === status && styles.optionTextActive,
                ]}>
                {status.replace('_', ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Type:</Text>
        <View style={styles.options}>
          {types.map(type => (
            <TouchableOpacity
              key={type}
              style={[
                styles.option,
                filters.type === type && styles.optionActive,
              ]}
              onPress={() =>
                onFilterChange({
                  ...filters,
                  type: type === 'all' ? undefined : type,
                })
              }>
              <Text
                style={[
                  styles.optionText,
                  filters.type === type && styles.optionTextActive,
                ]}>
                {type.replace('_', ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  section: {
    marginBottom: SIZES.padding,
  },
  label: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginBottom: SIZES.padding / 2,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZES.padding / 2,
  },
  option: {
    paddingHorizontal: SIZES.padding,
    paddingVertical: SIZES.padding / 2,
    borderRadius: SIZES.borderRadius / 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  optionActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  optionText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    textTransform: 'capitalize',
  },
  optionTextActive: {
    color: '#fff',
  },
});

export default FilterControls;
