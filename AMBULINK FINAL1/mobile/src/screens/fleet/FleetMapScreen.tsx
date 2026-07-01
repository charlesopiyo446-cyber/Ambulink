import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, StyleSheet, TouchableOpacity, Text, FlatList,
  Linking, Alert,
} from 'react-native';
import MapView from '../../components/MapView';
import AmbulanceMarker from '../../components/AmbulanceMarker';
import ClientMarker from '../../components/ClientMarker';
import firebaseService, { FirebaseAmbulance } from '../../services/firebaseService';
import { mobileWsService } from '../../services/websocketService';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { num, isValidCoord } from '../../utils/coords';

interface DeploymentDetail {
  id: number;
  ambulance_id: number;
  driver_id: number;
  driver_name: string;
  driver_phone: string;
  plate_number: string;
  model?: string;
  tenant_id: number;
  tenant_name: string;
  deployment_source: string;
  deployed_at: string;
}

interface ClientPosition {
  clientId: number;
  lat: number;
  lng: number;
}

const FleetMapScreen: React.FC = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  const [ambulances, setAmbulances] = useState<{ [key: string]: FirebaseAmbulance }>({});
  const [deployments, setDeployments] = useState<DeploymentDetail[]>([]);
  const [clientPositions, setClientPositions] = useState<ClientPosition[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [showList, setShowList] = useState(false);
  const mapRef = useRef<any>(null);
  const centeredRef = useRef(false);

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

  // Instant marker recolour when a driver changes operational status — and instant
  // REMOVAL when a driver undeploys (status 'offline'), so the fleet map only ever
  // shows currently-deployed units.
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
  // then re-seed every 15 s as a safety net. WebSocket `ambulance_moved` is the
  // primary realtime channel, but a missed event (WS reconnect, backend restart,
  // or this screen opened before a unit was deployed) would otherwise leave a
  // deployed ambulance off the map. The periodic re-pull guarantees every deployed
  // unit under this tenant shows within one cycle regardless of WS state.
  useEffect(() => {
    const seed = () => {
      apiClient.get('/location/fleet')
        .then(res => {
          const list = res.data?.data ?? [];
          // AUTHORITATIVE rebuild (not merge): /location/fleet is the source of truth
          // for which units are currently deployed (backend excludes undeployed units
          // + scopes by tenant). Rebuilding prunes any unit that was undeployed since
          // the last cycle, so stale markers can never accumulate. Live WS-updated
          // units remain because their fresh Redis GPS keeps them in this response.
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
  }, []);

  // FALLBACK transport: Firebase RTDB mirror (kept for environments where it is configured).
  useEffect(() => {
    firebaseService.subscribeToAllAmbulances((data) => {
      if (data && Object.keys(data).length) {
        // Guard the fallback merge so it never re-introduces an undeployed unit: an
        // 'offline' mirror entry removes the marker instead of adding it back.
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
  }, []);

  // Fetch fleet overview (all deployments cross-tenant) for driver details
  const fetchDeployments = useCallback(async () => {
    try {
      const res = await apiClient.get('/deployment/fleet-overview');
      setDeployments(res.data.data?.deployments || []);
    } catch {}
  }, []);

  useEffect(() => {
    fetchDeployments();
    const interval = setInterval(fetchDeployments, 30000);
    return () => clearInterval(interval);
  }, [fetchDeployments]);

  // Real-time client positions via WebSocket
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

  const filteredAmbulances = Object.entries(ambulances).filter(([key, amb]) =>
    filter === 'all' ? true : (amb.status || 'offline') === filter
  );

  // Per spec 4.6.5: status summary so the fleet manager sees the whole fleet's
  // status at a glance alongside the live map.
  const statusCounts = Object.values(ambulances).reduce(
    (acc, a) => {
      const s = a.status || 'offline';
      acc.total += 1;
      if (s === 'available') acc.available += 1;
      else if (s === 'en_route') acc.enRoute += 1;
      else if (s === 'transporting' || s === 'on_scene') acc.transporting += 1;
      else acc.offline += 1;
      return acc;
    },
    { total: 0, available: 0, enRoute: 0, transporting: 0, offline: 0 },
  );

  // Auto-center on the actual fleet (once) instead of the hardcoded Kampala default.
  useEffect(() => {
    if (centeredRef.current || !mapRef.current) return;
    const pts: { latitude: number; longitude: number }[] = [];
    Object.values(ambulances).forEach((a: any) => {
      if (isValidCoord(a?.lat, a?.lng)) pts.push({ latitude: num(a.lat), longitude: num(a.lng) });
    });
    clientPositions.forEach(c => {
      if (isValidCoord(c.lat, c.lng)) pts.push({ latitude: num(c.lat), longitude: num(c.lng) });
    });
    if (pts.length === 1) {
      mapRef.current.animateCamera({ center: pts[0], zoom: 14 }, { duration: 600 });
      centeredRef.current = true;
    } else if (pts.length > 1) {
      mapRef.current.fitToCoordinates(pts, { edgePadding: { top: 120, right: 60, bottom: 120, left: 60 }, animated: true });
      centeredRef.current = true;
    }
  }, [ambulances, clientPositions]);

  const getDeploymentForAmb = (ambId: number) =>
    deployments.find(d => d.ambulance_id === ambId);

  const isOwnTenant = (ambId: number) => {
    const dep = getDeploymentForAmb(ambId);
    return dep?.tenant_id === (user as any)?.tenantId;
  };

  const handleCall = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() =>
      Alert.alert('Error', 'Unable to make call')
    );
  };

  return (
    <View style={styles.container}>
      {/* Status summary bar — whole-fleet status at a glance (spec 4.6.5) */}
      <View style={styles.statusBar}>
        <View style={styles.statusItem}>
          <Text style={styles.statusNum}>{statusCounts.total}</Text>
          <Text style={styles.statusLbl}>Total</Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={[styles.statusNum, { color: COLORS.available }]}>{statusCounts.available}</Text>
          <Text style={styles.statusLbl}>Available</Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={[styles.statusNum, { color: COLORS.enRoute }]}>{statusCounts.enRoute}</Text>
          <Text style={styles.statusLbl}>En route</Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={[styles.statusNum, { color: COLORS.transporting }]}>{statusCounts.transporting}</Text>
          <Text style={styles.statusLbl}>Transporting</Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={[styles.statusNum, { color: COLORS.offline }]}>{statusCounts.offline}</Text>
          <Text style={styles.statusLbl}>Offline</Text>
        </View>
      </View>

      {/* Filter bar */}
      <View style={styles.filterBar}>
        {['all', 'available', 'en_route', 'offline'].map(s => (
          <TouchableOpacity
            key={s}
            style={[styles.filterBtn, filter === s && styles.filterBtnActive]}
            onPress={() => setFilter(s)}
          >
            <Text style={[styles.filterText, filter === s && styles.filterTextActive]}>
              {s === 'en_route' ? 'On Route' : s.charAt(0).toUpperCase() + s.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={[styles.filterBtn, styles.listToggle]}
          onPress={() => setShowList(v => !v)}
        >
          <Text style={styles.filterText}>{showList ? 'Map' : 'List'}</Text>
        </TouchableOpacity>
      </View>

      {/* Map */}
      <MapView ref={mapRef} style={showList ? styles.mapSmall : styles.map}>
        {filteredAmbulances.map(([key, ambulance]) => {
          const ambId = ambulance.ambulance_id ?? parseInt(key);
          return (
            <AmbulanceMarker
              key={key}
              ambulanceId={ambId}
              latitude={ambulance.lat}
              longitude={ambulance.lng}
              heading={ambulance.heading}
              status={ambulance.status || 'offline'}
              plateNumber={getDeploymentForAmb(ambId)?.plate_number}
              incident={(ambulance as any).incident}
              incidentSeverity={(ambulance as any).incidentSeverity}
            />
          );
        })}

        {/* Active client positions as human figures */}
        {clientPositions.map(cp => (
          <ClientMarker
            key={`client-${cp.clientId}`}
            latitude={cp.lat}
            longitude={cp.lng}
            title="Client"
          />
        ))}
      </MapView>

      {/* Ambulance detail list */}
      {showList && (
        <FlatList
          style={styles.list}
          data={deployments}
          keyExtractor={item => item.id.toString()}
          renderItem={({ item }) => {
            const own = item.tenant_id === user?.tenantId;
            return (
              <View style={[styles.listItem, !own && styles.listItemExternal]}>
                <View style={styles.listItemHeader}>
                  <Text style={styles.plateText}>{item.plate_number}</Text>
                  <View style={[styles.tenantBadge, own && styles.tenantBadgeOwn]}>
                    <Text style={styles.tenantBadgeText}>
                      {own ? 'Your Fleet' : item.tenant_name}
                    </Text>
                  </View>
                </View>
                <Text style={styles.driverName}>{item.driver_name}</Text>
                <View style={styles.listItemActions}>
                  <TouchableOpacity
                    style={styles.callBtn}
                    onPress={() => handleCall(item.driver_phone)}
                  >
                    <Text style={styles.callBtnText}>📞 {item.driver_phone}</Text>
                  </TouchableOpacity>
                </View>
                {item.model && (
                  <Text style={styles.modelText}>{item.model}</Text>
                )}
              </View>
            );
          }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No active deployments across any tenant</Text>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  statusBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#fff',
    paddingVertical: SIZES.padding * 0.6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  statusItem: { alignItems: 'center', minWidth: 52 },
  statusNum: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  statusLbl: {
    fontSize: 10,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  filterBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    padding: SIZES.padding / 2,
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: SIZES.padding / 2,
    borderRadius: SIZES.borderRadius / 2,
    alignItems: 'center',
  },
  filterBtnActive: { backgroundColor: COLORS.primary },
  listToggle: { backgroundColor: '#e5e7eb' },
  filterText: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
    textTransform: 'capitalize',
  },
  filterTextActive: { color: '#fff' },
  map: { flex: 1 },
  mapSmall: { flex: 0.45 },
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
  clientMarkerText: { fontSize: 16 },
  list: {
    flex: 0.55,
    backgroundColor: '#f9fafb',
  },
  listItem: {
    backgroundColor: '#fff',
    marginHorizontal: SIZES.padding / 2,
    marginVertical: 4,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 1,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  listItemExternal: { borderLeftColor: '#9ca3af' },
  listItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  plateText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  tenantBadge: {
    backgroundColor: '#e5e7eb',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  tenantBadgeOwn: { backgroundColor: '#d1fae5' },
  tenantBadgeText: {
    fontSize: 10,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
  driverName: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginBottom: 4,
  },
  listItemActions: { flexDirection: 'row', gap: 8 },
  callBtn: {
    backgroundColor: '#eff6ff',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  callBtnText: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: '#1d4ed8',
  },
  modelText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  emptyText: {
    textAlign: 'center',
    color: COLORS.textSecondary,
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: SIZES.padding * 2,
  },
});

export default FleetMapScreen;
