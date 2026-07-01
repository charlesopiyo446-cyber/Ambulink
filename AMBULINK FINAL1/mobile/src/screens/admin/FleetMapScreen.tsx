import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Marker } from 'react-native-maps';
import MapView from '../../components/MapView';
import AmbulanceMarker from '../../components/AmbulanceMarker';
import ClientMarker from '../../components/ClientMarker';
import firebaseService, { FirebaseAmbulance } from '../../services/firebaseService';
import { mobileWsService } from '../../services/websocketService';
import apiClient from '../../services/api';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import TenantSwitcherBar from '../../components/TenantSwitcherBar';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { num, isValidCoord } from '../../utils/coords';

interface ClientPosition {
  clientId: number;
  lat: number;
  lng: number;
}

interface RequestPin {
  id: number;
  scene_lat: number;
  scene_lng: number;
  request_type: string;
  emergency_type?: string;
  status: string;
  client_name?: string;
}

const FleetMapScreen: React.FC = () => {
  const user = useSelector((s: RootState) => s.auth.user);
  const actingTenantId = useSelector((s: RootState) => s.auth.actingTenantId);
  // A super admin must pick a tenant before any live deployments are shown.
  const needsTenantSelection = user?.role === 'super_admin' && !actingTenantId;
  const [ambulances, setAmbulances] = useState<{ [key: string]: FirebaseAmbulance }>({});
  // id → number plate. /location/fleet carries no plate (it is the lean realtime feed),
  // so the map markers showed "#<id>" instead of the documented number-plate pill. Join
  // the tenant's /ambulances list to label each marker with its real plate (same approach
  // the web LiveMapPage + fleet-manager map use).
  const [plates, setPlates] = useState<{ [key: string]: string }>({});
  const [clientPositions, setClientPositions] = useState<ClientPosition[]>([]);
  const [requestPins, setRequestPins] = useState<RequestPin[]>([]);
  const [showRequests, setShowRequests] = useState(true);
  const [showAmbulances, setShowAmbulances] = useState(true);
  const mapRef = useRef<any>(null);
  const centeredRef = useRef(false); // auto-center on real data only ONCE, then let the user pan

  // Merge a single live position into the ambulances map (used by WS + REST seed)
  const mergeAmbulance = useCallback((id: number, patch: Partial<FirebaseAmbulance>) => {
    // Drop undefined values so a partial update never blanks an existing field (e.g. status)
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    setAmbulances(prev => ({
      ...prev,
      [String(id)]: {
        ...(prev[String(id)] || {}),
        ambulance_id: id,
        ...clean,
      } as FirebaseAmbulance,
    }));
  }, []);

  // Remove a unit from the map so its marker disappears immediately (driver undeploy).
  const removeAmbulance = useCallback((id: number) => {
    setAmbulances(prev => {
      if (!prev[String(id)]) return prev;
      const next = { ...prev };
      delete next[String(id)];
      return next;
    });
  }, []);

  // PRIMARY transport (spec 4.6): live ambulance positions via WebSocket.
  useEffect(() => {
    const handleAmbulanceMoved = (d: any) => {
      const id = d.ambulanceId ?? d.ambulance_id;
      if (id == null) return;
      mergeAmbulance(Number(id), {
        lat: d.lat,
        lng: d.lng,
        heading: d.heading ?? 0,
        speed: d.speed_kmh ?? d.speed ?? 0,
        status: d.status ?? undefined,
        updated_at: d.ts ? d.ts * 1000 : Date.now(),
      });
    };
    mobileWsService.on('ambulance_moved', handleAmbulanceMoved);
    return () => mobileWsService.off('ambulance_moved', handleAmbulanceMoved);
  }, [mergeAmbulance]);

  // Instant marker recolour when a driver changes operational status.
  useEffect(() => {
    const handleStatusChanged = (d: any) => {
      const id = d.ambulanceId ?? d.ambulance_id;
      if (id == null) return;
      if (d.status === 'offline') { removeAmbulance(Number(id)); return; }
      if (!d.status) return;
      mergeAmbulance(Number(id), { status: d.status });
    };
    mobileWsService.on('driver_status_changed', handleStatusChanged);
    return () => mobileWsService.off('driver_status_changed', handleStatusChanged);
  }, [mergeAmbulance, removeAmbulance]);

  // Seed positions from Redis (REST) so markers appear before the first WS ping,
  // then re-seed every 15 s as a safety net so a deployed unit still appears even
  // if a WebSocket `ambulance_moved` event is missed (reconnect / backend restart /
  // screen opened before deployment).
  useEffect(() => {
    if (needsTenantSelection) return; // wait for the SA to choose a tenant
    // Clear any units from a previously-selected tenant so the map only shows the
    // current tenant's deployments after a super-admin switches context.
    setAmbulances({});
    centeredRef.current = false;
    const seed = () => {
      apiClient.get('/location/fleet')
        .then(res => {
          const list = res.data?.data ?? [];
          // AUTHORITATIVE rebuild (not merge): /location/fleet is the source of truth
          // for currently-deployed units (backend excludes undeployed + scopes by
          // tenant), so rebuilding prunes any unit undeployed since the last cycle.
          setAmbulances(prev => {
            const next: { [key: string]: FirebaseAmbulance } = {};
            for (const a of list) {
              const id = a.ambulanceId ?? a.ambulance_id;
              if (id == null) continue;
              const key = String(id);
              next[key] = {
                ...(prev[key] || {}),
                ambulance_id: Number(id),
                lat: a.lat,
                lng: a.lng,
                heading: a.heading ?? 0,
                speed: a.speed_kmh ?? 0,
                status: a.status ?? prev[key]?.status,
                incident: !!a.incident,
                incidentSeverity: a.incidentSeverity,
                updated_at: a.ts ? a.ts * 1000 : Date.now(),
              } as FirebaseAmbulance;
            }
            return next;
          });
        })
        .catch(() => {});
    };
    seed();
    const interval = setInterval(seed, 15000);
    return () => clearInterval(interval);
  }, [needsTenantSelection, actingTenantId]);

  // Plate labels: load the tenant's ambulances (camelCased by apiClient) once per tenant
  // and keep an id → plate map so every marker shows its real number plate (doc §14
  // "ambulance = vehicle icon + number-plate pill") instead of "#<id>".
  useEffect(() => {
    if (needsTenantSelection) { setPlates({}); return; }
    let active = true;
    apiClient.get('/ambulances')
      .then(res => {
        if (!active) return;
        const list = res.data?.data?.ambulances ?? res.data?.data ?? [];
        const map: { [key: string]: string } = {};
        for (const a of list) {
          const id = a.id ?? a.ambulanceId;
          const plate = a.plateNumber ?? a.plate_number;
          if (id != null && plate) map[String(id)] = plate;
        }
        setPlates(map);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [needsTenantSelection, actingTenantId]);

  // FALLBACK transport: Firebase RTDB mirror (kept for environments where it is
  // configured). Skipped for super_admin — its /live/ambulances feed is cross-tenant
  // and would leak other tenants' units into a tenant-scoped SA view; the REST seed
  // + tenant-watched WebSocket already give the SA accurate tenant-scoped positions.
  useEffect(() => {
    if (user?.role === 'super_admin') return;
    firebaseService.subscribeToAllAmbulances((data) => {
      if (data && Object.keys(data).length) {
        // Guard the fallback merge so an 'offline' (undeployed) mirror entry removes
        // the marker instead of re-introducing it.
        setAmbulances(prev => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(data)) {
            if ((v as any)?.status === 'offline') { delete next[k]; continue; }
            next[k] = v as FirebaseAmbulance;
          }
          return next;
        });
      }
    });
    return () => firebaseService.unsubscribeFromFleet();
  }, [user?.role]);

  // Real-time client positions for active requests
  useEffect(() => {
    const handleClientMoved = (data: any) => {
      setClientPositions(prev => {
        const idx = prev.findIndex(c => c.clientId === data.clientId);
        const updated = { clientId: data.clientId, lat: data.lat, lng: data.lng };
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = updated;
          return next;
        }
        return [...prev, updated];
      });
    };
    mobileWsService.on('client_moved', handleClientMoved);
    return () => mobileWsService.off('client_moved', handleClientMoved);
  }, []);

  // Fetch pending/active request pins and refresh every 30 s
  const fetchRequestPins = useCallback(async () => {
    try {
      const res = await apiClient.get('/requests/map-pins');
      setRequestPins(res.data?.data ?? []);
    } catch (_) {}
  }, []);

  useEffect(() => {
    fetchRequestPins();
    const interval = setInterval(fetchRequestPins, 30000);
    // Refresh on new request from WebSocket
    mobileWsService.on('request_created', fetchRequestPins);
    mobileWsService.on('request_updated', fetchRequestPins);
    return () => {
      clearInterval(interval);
      mobileWsService.off('request_created', fetchRequestPins);
      mobileWsService.off('request_updated', fetchRequestPins);
    };
  }, [fetchRequestPins]);

  const activeCount = Object.values(ambulances).filter(a => a.status !== 'offline').length;
  const pendingCount = requestPins.filter(r => r.status === 'pending').length;

  // Auto-center the map on the ACTUAL ambulances + request scenes (once) so it
  // shows where the fleet really is — not a hardcoded Kampala default.
  useEffect(() => {
    if (centeredRef.current || !mapRef.current) return;
    const pts: { latitude: number; longitude: number }[] = [];
    Object.values(ambulances).forEach((a: any) => {
      if (isValidCoord(a?.lat, a?.lng)) pts.push({ latitude: num(a.lat), longitude: num(a.lng) });
    });
    requestPins.forEach(r => {
      if (isValidCoord(r.scene_lat, r.scene_lng)) pts.push({ latitude: num(r.scene_lat), longitude: num(r.scene_lng) });
    });
    if (pts.length === 1) {
      mapRef.current.animateCamera({ center: pts[0], zoom: 14 }, { duration: 600 });
      centeredRef.current = true;
    } else if (pts.length > 1) {
      mapRef.current.fitToCoordinates(pts, { edgePadding: { top: 90, right: 60, bottom: 160, left: 60 }, animated: true });
      centeredRef.current = true;
    }
  }, [ambulances, requestPins]);

  // Super admin hasn't picked a tenant yet — prompt them to choose one.
  if (needsTenantSelection) {
    return (
      <View style={styles.container}>
        <TenantSwitcherBar />
        <View style={styles.prompt}>
          <Text style={styles.promptEmoji}>🏥</Text>
          <Text style={styles.promptTitle}>Select a tenant to view live deployments</Text>
          <Text style={styles.promptText}>
            Tap “Select tenant” above to choose which organisation's ambulances to track in real time.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <TenantSwitcherBar />
      <MapView ref={mapRef} style={styles.map}>
        {/* Ambulance markers — colored by status */}
        {showAmbulances && Object.entries(ambulances).map(([key, ambulance]) => {
          const ambId = ambulance.ambulance_id ?? parseInt(key);
          return (
            <AmbulanceMarker
              key={key}
              ambulanceId={ambId}
              plateNumber={plates[String(ambId)]}
              latitude={ambulance.lat}
              longitude={ambulance.lng}
              heading={ambulance.heading}
              status={ambulance.status || 'offline'}
              incident={(ambulance as any).incident}
              incidentSeverity={(ambulance as any).incidentSeverity}
            />
          );
        })}

        {/* Client positions for active requests as human figures */}
        {clientPositions.map(cp => (
          <ClientMarker
            key={`client-${cp.clientId}`}
            latitude={cp.lat}
            longitude={cp.lng}
            title="Client"
          />
        ))}

        {/* Request scene pins — red for emergency, blue for non-emergency */}
        {showRequests && requestPins.filter(rp => isValidCoord(rp.scene_lat, rp.scene_lng)).map(rp => (
          <Marker
            key={`req-${rp.id}`}
            coordinate={{ latitude: num(rp.scene_lat), longitude: num(rp.scene_lng) }}
            title={`#${rp.id} — ${rp.emergency_type ?? rp.request_type}`}
            description={`${rp.status.replace(/_/g, ' ')} · ${rp.client_name ?? ''}`}
            pinColor={rp.request_type === 'emergency' ? COLORS.danger : COLORS.secondary}
          />
        ))}
      </MapView>

      {/* Stats bar */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{Object.keys(ambulances).length}</Text>
          <Text style={styles.statLabel}>Fleet</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: COLORS.success }]}>{activeCount}</Text>
          <Text style={styles.statLabel}>Active</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: COLORS.danger }]}>{pendingCount}</Text>
          <Text style={styles.statLabel}>Pending</Text>
        </View>
      </View>

      {/* Layer toggle buttons */}
      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggle, showAmbulances && styles.toggleActive]}
          onPress={() => setShowAmbulances(v => !v)}
        >
          <Text style={[styles.toggleText, showAmbulances && styles.toggleTextActive]}>🚑 Ambulances</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggle, showRequests && styles.toggleActive]}
          onPress={() => setShowRequests(v => !v)}
        >
          <Text style={[styles.toggleText, showRequests && styles.toggleTextActive]}>📍 Requests</Text>
        </TouchableOpacity>
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        <Text style={styles.legendTitle}>Legend</Text>
        <View style={styles.legendRow}>
          <View style={[styles.dot, { backgroundColor: COLORS.success }]} />
          <Text style={styles.legendText}>Available</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.dot, { backgroundColor: COLORS.enRoute }]} />
          <Text style={styles.legendText}>En route</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.dot, { backgroundColor: COLORS.transporting }]} />
          <Text style={styles.legendText}>Transporting</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.dot, { backgroundColor: COLORS.danger }]} />
          <Text style={styles.legendText}>Emergency req.</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.dot, { backgroundColor: COLORS.secondary }]} />
          <Text style={styles.legendText}>Non-emergency</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  prompt: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SIZES.padding * 2 },
  promptEmoji: { fontSize: 56, marginBottom: 12 },
  promptTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, textAlign: 'center', marginBottom: 8 },
  promptText: { fontSize: 14, fontFamily: FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20 },
  clientMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F59E0B',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    elevation: 3,
  },
  markerText: { fontSize: 16 },
  statsBar: {
    position: 'absolute',
    top: SIZES.padding,
    left: SIZES.padding,
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding * 0.75,
    gap: SIZES.padding,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  statItem: { alignItems: 'center', minWidth: 36 },
  statNumber: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  statLabel: {
    fontSize: 10,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  toggleRow: {
    position: 'absolute',
    top: SIZES.padding,
    right: SIZES.padding,
    gap: 6,
  },
  toggle: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    elevation: 3,
    marginBottom: 4,
  },
  toggleActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  toggleText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  toggleTextActive: { color: '#fff' },
  legend: {
    position: 'absolute',
    bottom: SIZES.padding * 2,
    left: SIZES.padding,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding * 0.75,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  legendTitle: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10,
    fontFamily: FONTS.regular,
    color: COLORS.text,
  },
});

export default FleetMapScreen;
