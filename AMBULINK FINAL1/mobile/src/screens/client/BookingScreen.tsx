import React, {useState, useEffect} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  ActivityIndicator,
  Dimensions,
} from 'react-native';

const SCREEN_HEIGHT = Dimensions.get('window').height;
import {useNavigation} from '@react-navigation/native';
import {
  useCreateNonEmergencyRequestMutation,
  useListTenantsQuery,
} from '../../redux/api/endpoints';
import useLocation from '../../hooks/useLocation';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import {formatCurrency} from '../../utils/formatters';
import LoadingSpinner from '../../components/LoadingSpinner';

type PaymentMethod = 'cash' | 'momo';

const BookingScreen: React.FC = () => {
  const navigation = useNavigation();
  const {location} = useLocation();
  const [createRequest, {isLoading}] = useCreateNonEmergencyRequestMutation();
  const {data: tenantsData} = useListTenantsQuery(undefined);

  const tenants: any[] = tenantsData?.data?.tenants || [];

  const [destination, setDestination] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [selectedTenantId, setSelectedTenantId] = useState<number | null>(null);
  const [showTenantList, setShowTenantList] = useState(false);
  const [plateNumber, setPlateNumber] = useState('');
  const [agreedAmount, setAgreedAmount] = useState('');
  const [ambulancesNeeded, setAmbulancesNeeded] = useState(1);
  const [notes, setNotes] = useState('');

  const selectedTenant = tenants.find(t => t.id === selectedTenantId) || null;

  // Change Set B: a 'free' (or government) provider charges nothing — hide payment.
  const isFreeTenant = !!selectedTenant && (
    selectedTenant.serviceBillingPolicy === 'free' ||
    selectedTenant.service_billing_policy === 'free' ||
    selectedTenant.type === 'government'
  );

  const handleBooking = async () => {
    // Change Set C: location is OPTIONAL for non-emergency bookings. We still need
    // a destination so the crew knows where to go.
    if (!destination.trim()) {
      Alert.alert('Required', 'Please enter a destination address');
      return;
    }

    if (!selectedTenantId) {
      Alert.alert('Required', 'Please select an ambulance service provider');
      return;
    }

    try {
      const payload: any = {
        destination_address: destination,
        // Free providers bill nothing; the backend is authoritative, but send 'none'.
        payment_method: isFreeTenant ? 'none' : paymentMethod,
        preferred_tenant_id: selectedTenantId,
      };

      // Change Set C: include GPS only when available (optional).
      if (location) {
        payload.scene_lat = location.lat;
        payload.scene_lng = location.lng;
      }

      if (pickupTime.trim()) {
        payload.pickup_at = pickupTime;
      }
      if (plateNumber.trim()) {
        payload.preferred_plate_number = plateNumber.trim().toUpperCase();
      }
      if (!isFreeTenant && agreedAmount && !isNaN(Number(agreedAmount))) {
        payload.agreed_amount_ugx = parseFloat(agreedAmount);
      }
      if (ambulancesNeeded > 1) {
        payload.ambulances_needed = ambulancesNeeded;
      }
      if (notes.trim()) {
        payload.notes = notes.trim();
      }

      const result = await createRequest(payload).unwrap();
      const requestId = result.data?.requestId || result.requestId;

      (navigation as any).replace('RequestTracking', {requestId});
    } catch (error: any) {
      Alert.alert('Booking Failed', error.message || 'Failed to create booking');
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}>
      <Text style={styles.title}>Book Ambulance</Text>
      <Text style={styles.subtitle}>Schedule a non-emergency transport</Text>

      {/* Tenant/Provider Selection - mandatory */}
      <Text style={styles.label}>Ambulance Service Provider *</Text>
      <TouchableOpacity
        style={styles.selector}
        onPress={() => setShowTenantList(!showTenantList)}>
        <Text style={[styles.selectorText, !selectedTenant && styles.placeholder]}>
          {selectedTenant
            ? `${selectedTenant.name} — ${selectedTenant.district}`
            : 'Select a provider...'}
        </Text>
        <Text style={styles.selectorArrow}>{showTenantList ? '▲' : '▼'}</Text>
      </TouchableOpacity>

      {showTenantList && (
        <View style={styles.dropdownList}>
          <ScrollView
            style={styles.dropdownScroll}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled>
            {tenants.length === 0 ? (
              <Text style={styles.noTenantsText}>No providers available</Text>
            ) : (
              tenants
                .filter(t => t.isActive !== false)
                .map(t => (
                  <TouchableOpacity
                    key={t.id}
                    style={[
                      styles.dropdownItem,
                      selectedTenantId === t.id && styles.dropdownItemSelected,
                    ]}
                    onPress={() => {
                      setSelectedTenantId(t.id);
                      setShowTenantList(false);
                    }}>
                    <Text style={styles.dropdownItemName}>{t.name}</Text>
                    <Text style={styles.dropdownItemSub}>
                      {t.district} — ID: {t.id}
                    </Text>
                  </TouchableOpacity>
                ))
            )}
          </ScrollView>
        </View>
      )}

      {selectedTenant && (
        <View style={styles.tenantInfo}>
          <Text style={styles.tenantInfoLabel}>Provider ID: {selectedTenant.id}</Text>
          <Text style={styles.tenantInfoLabel}>Type: {selectedTenant.type}</Text>
        </View>
      )}

      {/* Number of Ambulances */}
      <Text style={styles.label}>Number of Ambulances</Text>
      <View style={styles.countRow}>
        <TouchableOpacity
          style={[styles.countBtn, ambulancesNeeded <= 1 && styles.countBtnDisabled]}
          onPress={() => setAmbulancesNeeded(n => Math.max(1, n - 1))}
          disabled={ambulancesNeeded <= 1}>
          <Text style={styles.countBtnText}>−</Text>
        </TouchableOpacity>
        <Text style={styles.countValue}>{ambulancesNeeded}</Text>
        <TouchableOpacity
          style={[styles.countBtn, ambulancesNeeded >= 3 && styles.countBtnDisabled]}
          onPress={() => setAmbulancesNeeded(n => Math.min(3, n + 1))}
          disabled={ambulancesNeeded >= 3}>
          <Text style={styles.countBtnText}>+</Text>
        </TouchableOpacity>
        <Text style={styles.countHint}>Max 3</Text>
      </View>

      {/* Destination - mandatory */}
      <Text style={styles.label}>Destination Address *</Text>
      <TextInput
        style={styles.input}
        value={destination}
        onChangeText={setDestination}
        placeholder="e.g. Gulu Hospital, Plot 14 Acholi Road"
        autoCapitalize="words"
      />

      {/* Preferred Plate Number - optional */}
      <Text style={styles.label}>Preferred Ambulance Plate Number (Optional)</Text>
      <TextInput
        style={styles.input}
        value={plateNumber}
        onChangeText={setPlateNumber}
        placeholder="e.g. UAZ 123A"
        autoCapitalize="characters"
      />

      {/* Pickup Time - optional */}
      <Text style={styles.label}>Agreed Pickup Time (Optional)</Text>
      <TextInput
        style={styles.input}
        value={pickupTime}
        onChangeText={setPickupTime}
        placeholder="YYYY-MM-DD HH:MM (leave blank for ASAP)"
      />

      {/* Payment — only when the selected provider charges for the service.
          A 'free' / government provider needs no payment (Change Set B). */}
      {isFreeTenant ? (
        <View style={styles.freeBanner}>
          <Text style={styles.freeBannerTitle}>Free service</Text>
          <Text style={styles.freeBannerText}>
            {selectedTenant?.name} provides this ambulance service at no charge. No payment required.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.label}>Payment Method *</Text>
          <View style={styles.paymentRow}>
            <TouchableOpacity
              style={[
                styles.paymentOption,
                paymentMethod === 'cash' && styles.paymentOptionSelected,
              ]}
              onPress={() => setPaymentMethod('cash')}>
              <Text
                style={[
                  styles.paymentOptionText,
                  paymentMethod === 'cash' && styles.paymentOptionTextSelected,
                ]}>
                Cash
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.paymentOption,
                paymentMethod === 'momo' && styles.paymentOptionSelected,
              ]}
              onPress={() => setPaymentMethod('momo')}>
              <Text
                style={[
                  styles.paymentOptionText,
                  paymentMethod === 'momo' && styles.paymentOptionTextSelected,
                ]}>
                Mobile Money
              </Text>
            </TouchableOpacity>
          </View>

          {/* Agreed Amount - optional */}
          <Text style={styles.label}>Agreed Amount (UGX) (Optional)</Text>
          <TextInput
            style={styles.input}
            value={agreedAmount}
            onChangeText={setAgreedAmount}
            placeholder="e.g. 75000"
            keyboardType="numeric"
          />

          {agreedAmount && !isNaN(Number(agreedAmount)) && (
            <View style={styles.fareContainer}>
              <Text style={styles.fareLabel}>Agreed Amount</Text>
              <Text style={styles.fareValue}>{formatCurrency(parseFloat(agreedAmount))}</Text>
            </View>
          )}
        </>
      )}

      {/* Special Instructions - optional */}
      <Text style={styles.label}>Special Instructions (Optional)</Text>
      <TextInput
        style={[styles.input, styles.notesInput]}
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. patient on a stretcher, needs oxygen..."
        multiline
        numberOfLines={3}
        textAlignVertical="top"
      />

      <TouchableOpacity
        style={styles.button}
        onPress={handleBooking}
        disabled={isLoading}>
        <Text style={styles.buttonText}>
          {isLoading ? 'Booking...' : 'Confirm & Book'}
        </Text>
      </TouchableOpacity>

      {isLoading && <LoadingSpinner fullScreen />}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  contentContainer: {
    padding: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 4,
  },
  title: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#666',
    marginBottom: SIZES.padding * 1.5,
  },
  label: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginBottom: SIZES.padding / 3,
    marginTop: SIZES.padding / 2,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    marginBottom: SIZES.padding / 2,
    fontSize: 15,
    fontFamily: FONTS.regular,
    backgroundColor: '#fafafa',
  },
  selector: {
    height: 50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    marginBottom: SIZES.padding / 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fafafa',
  },
  selectorText: {
    fontSize: 15,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    flex: 1,
  },
  placeholder: {
    color: '#aaa',
  },
  selectorArrow: {
    fontSize: 12,
    color: '#666',
  },
  dropdownList: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding / 2,
    backgroundColor: '#fff',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    // Prevent overflow on screens with few providers listed
    overflow: 'hidden',
  },
  dropdownScroll: {
    maxHeight: SCREEN_HEIGHT * 0.25, // At most 25% of screen height
  },
  dropdownItem: {
    padding: SIZES.padding,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  dropdownItemSelected: {
    backgroundColor: `${COLORS.primary}15`,
  },
  dropdownItemName: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  dropdownItemSub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#888',
    marginTop: 2,
  },
  noTenantsText: {
    padding: SIZES.padding,
    fontSize: 14,
    color: '#888',
    textAlign: 'center',
  },
  tenantInfo: {
    flexDirection: 'row',
    gap: SIZES.padding * 1.5,
    paddingHorizontal: SIZES.padding / 2,
    marginBottom: SIZES.padding / 2,
  },
  tenantInfoLabel: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#666',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding,
    marginBottom: SIZES.padding,
  },
  countBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
  countBtnDisabled: { opacity: 0.4 },
  countBtnText: {
    fontSize: 20,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    lineHeight: 22,
  },
  countValue: {
    fontSize: 20,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    minWidth: 28,
    textAlign: 'center',
  },
  countHint: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  paymentRow: {
    flexDirection: 'row',
    gap: SIZES.padding,
    marginBottom: SIZES.padding / 2,
  },
  paymentOption: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
  paymentOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  paymentOptionText: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  paymentOptionTextSelected: {
    color: '#fff',
  },
  fareContainer: {
    backgroundColor: COLORS.background,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
  },
  fareLabel: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding / 4,
  },
  fareValue: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
  },
  notesInput: {
    height: 80,
    paddingTop: 10,
  },
  freeBanner: {
    backgroundColor: '#E8F5E9',
    borderWidth: 1,
    borderColor: '#34A853',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginTop: SIZES.padding / 2,
    marginBottom: SIZES.padding / 2,
  },
  freeBannerTitle: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: '#1B5E20',
    marginBottom: 2,
  },
  freeBannerText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#2E7D32',
  },
  button: {
    height: 52,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SIZES.padding,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
});

export default BookingScreen;
