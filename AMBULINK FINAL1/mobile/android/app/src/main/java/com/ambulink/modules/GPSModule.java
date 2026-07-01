package com.ambulink.modules;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.location.Location;
import android.os.Build;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.android.gms.tasks.CancellationTokenSource;

public class GPSModule extends ReactContextBaseJavaModule {
    private static final String MODULE_NAME = "GPSModule";
    private static final String LOCATION_EVENT = "LocationUpdate";
    private static final String LOCATION_ACTION = "com.ambulink.LOCATION_UPDATE";
    private static final float MAX_ACCURACY = 50.0f;
    private static final float MAX_SPEED = 50.0f;

    private FusedLocationProviderClient fusedLocationClient;
    private BroadcastReceiver locationReceiver;
    private int listenerCount = 0;

    public GPSModule(ReactApplicationContext reactContext) {
        super(reactContext);
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(reactContext);
    }

    @Override
    @NonNull
    public String getName() {
        return MODULE_NAME;
    }

    // Required by NativeEventEmitter — called when JS adds a listener
    @ReactMethod
    public void addListener(String eventName) {
        if (listenerCount == 0) {
            registerReceiver();
        }
        listenerCount++;
    }

    // Required by NativeEventEmitter — called when JS removes listeners
    @ReactMethod
    public void removeListeners(int count) {
        listenerCount = Math.max(0, listenerCount - count);
        if (listenerCount == 0) {
            unregisterReceiver();
        }
    }

    private void registerReceiver() {
        if (locationReceiver != null) return;

        locationReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!LOCATION_ACTION.equals(intent.getAction())) return;

                // Map ForegroundService broadcast extras → LocationData fields expected by gpsService.ts
                WritableMap map = Arguments.createMap();
                map.putDouble("lat", intent.getDoubleExtra("latitude", 0));
                map.putDouble("lng", intent.getDoubleExtra("longitude", 0));
                map.putDouble("accuracy", intent.getFloatExtra("accuracy", 0));
                map.putDouble("heading", intent.getFloatExtra("bearing", 0));
                map.putDouble("speed", intent.getFloatExtra("speed", 0));
                map.putDouble("timestamp", intent.getLongExtra("timestamp", 0));

                emitEvent(LOCATION_EVENT, map);
            }
        };

        IntentFilter filter = new IntentFilter(LOCATION_ACTION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getReactApplicationContext().registerReceiver(
                locationReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getReactApplicationContext().registerReceiver(locationReceiver, filter);
        }
    }

    private void unregisterReceiver() {
        if (locationReceiver == null) return;
        try {
            getReactApplicationContext().unregisterReceiver(locationReceiver);
        } catch (IllegalArgumentException ignored) {}
        locationReceiver = null;
    }

    private void emitEvent(String name, WritableMap data) {
        ReactApplicationContext ctx = getReactApplicationContext();
        if (ctx.hasActiveReactInstance()) {
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
               .emit(name, data);
        }
    }

    @ReactMethod
    public void getCurrentLocation(Promise promise) {
        try {
            CancellationTokenSource cancellationTokenSource = new CancellationTokenSource();
            fusedLocationClient.getCurrentLocation(
                Priority.PRIORITY_HIGH_ACCURACY,
                cancellationTokenSource.getToken()
            ).addOnSuccessListener(location -> {
                if (location != null && isValidLocation(location)) {
                    promise.resolve(locationToMap(location));
                } else {
                    promise.reject("INVALID_LOCATION", "Location is invalid or accuracy too low");
                }
            }).addOnFailureListener(e -> promise.reject("ERROR", e.getMessage()));
        } catch (SecurityException e) {
            promise.reject("PERMISSION_DENIED", "Location permission not granted");
        }
    }

    private boolean isValidLocation(Location location) {
        if (location.getAccuracy() > MAX_ACCURACY) return false;
        if (location.hasSpeed() && location.getSpeed() > MAX_SPEED) return false;
        return true;
    }

    private WritableMap locationToMap(Location location) {
        WritableMap map = Arguments.createMap();
        map.putDouble("lat", location.getLatitude());
        map.putDouble("lng", location.getLongitude());
        map.putDouble("accuracy", location.getAccuracy());
        map.putDouble("heading", location.getBearing());
        map.putDouble("speed", location.getSpeed());
        map.putDouble("timestamp", location.getTime());
        return map;
    }
}
