import database from '@react-native-firebase/database';

export interface FirebaseRequest {
  request_id: number;
  status: string;
  scene_lat: number;
  scene_lng: number;
  ambulance_id?: number;
  driver_id?: number;
  eta_seconds?: number;
  updated_at: number;
}

export interface FirebaseAmbulance {
  ambulance_id: number;
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  status: string;
  driver_id?: number;
  updated_at: number;
}

class FirebaseService {
  private requestRefs: Map<number, {ref: any; listener: any}> = new Map();
  private ambulanceRefs: Map<number, {ref: any; listener: any}> = new Map();
  private fleetRef: {ref: any; listener: any} | null = null;

  subscribeToRequest(
    requestId: number,
    callback: (data: FirebaseRequest | null) => void
  ): void {
    // Unsubscribe any existing listener for this request first
    this.unsubscribeFromRequest(requestId);

    const ref = database().ref(`/live/requests/${requestId}`);
    const listener = ref.on('value', (snapshot: any) => {
      callback(snapshot.val());
    }, (error: any) => {
      console.error(`Firebase request ${requestId} error:`, error);
    });

    this.requestRefs.set(requestId, {ref, listener});
  }

  unsubscribeFromRequest(requestId: number): void {
    const refData = this.requestRefs.get(requestId);
    if (refData) {
      refData.ref.off('value', refData.listener);
      this.requestRefs.delete(requestId);
    }
  }

  subscribeToAmbulance(
    ambulanceId: number,
    callback: (data: FirebaseAmbulance | null) => void
  ): void {
    this.unsubscribeFromAmbulance(ambulanceId);

    const ref = database().ref(`/live/ambulances/${ambulanceId}`);
    const listener = ref.on('value', (snapshot: any) => {
      callback(snapshot.val());
    }, (error: any) => {
      console.error(`Firebase ambulance ${ambulanceId} error:`, error);
    });

    this.ambulanceRefs.set(ambulanceId, {ref, listener});
  }

  unsubscribeFromAmbulance(ambulanceId: number): void {
    const refData = this.ambulanceRefs.get(ambulanceId);
    if (refData) {
      refData.ref.off('value', refData.listener);
      this.ambulanceRefs.delete(ambulanceId);
    }
  }

  subscribeToFleet(
    tenantId: number,
    callback: (ambulances: {[key: string]: FirebaseAmbulance}) => void
  ): void {
    this.unsubscribeFromFleet();

    const ref = database()
      .ref('/live/ambulances')
      .orderByChild('tenant_id')
      .equalTo(tenantId);

    const listener = ref.on('value', (snapshot: any) => {
      callback(snapshot.val() || {});
    }, (error: any) => {
      console.error('Firebase fleet error:', error);
    });

    this.fleetRef = {ref, listener};
  }

  /** Subscribe to ALL ambulances across all tenants (for fleet manager cross-tenant view) */
  subscribeToAllAmbulances(
    callback: (ambulances: {[key: string]: FirebaseAmbulance}) => void
  ): void {
    this.unsubscribeFromFleet();

    const ref = database().ref('/live/ambulances');
    const listener = ref.on('value', (snapshot: any) => {
      callback(snapshot.val() || {});
    }, (error: any) => {
      console.error('Firebase all-ambulances error:', error);
    });

    this.fleetRef = {ref, listener};
  }

  unsubscribeFromFleet(): void {
    if (this.fleetRef) {
      this.fleetRef.ref.off('value', this.fleetRef.listener);
      this.fleetRef = null;
    }
  }

  unsubscribeAll(): void {
    this.requestRefs.forEach(refData => refData.ref.off('value', refData.listener));
    this.requestRefs.clear();

    this.ambulanceRefs.forEach(refData => refData.ref.off('value', refData.listener));
    this.ambulanceRefs.clear();

    this.unsubscribeFromFleet();
  }

  async updateAmbulanceLocation(
    ambulanceId: number,
    location: {lat: number; lng: number; heading: number; speed: number; status: string}
  ): Promise<void> {
    try {
      await database()
        .ref(`/live/ambulances/${ambulanceId}`)
        .update({...location, updated_at: Date.now()});
    } catch (error) {
      console.error('Failed to update ambulance location in Firebase:', error);
      throw error;
    }
  }

  async updateRequestStatus(
    requestId: number,
    status: string,
    additionalData?: Record<string, unknown>
  ): Promise<void> {
    try {
      await database()
        .ref(`/live/requests/${requestId}`)
        .update({status, ...additionalData, updated_at: Date.now()});
    } catch (error) {
      console.error('Failed to update request status in Firebase:', error);
      throw error;
    }
  }
}

export default new FirebaseService();
