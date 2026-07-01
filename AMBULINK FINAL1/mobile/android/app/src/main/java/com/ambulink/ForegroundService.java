package com.ambulink;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.location.Location;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

public class ForegroundService extends Service {
    private static final String CHANNEL_ID = "ambulink_gps_channel";
    private static final int NOTIFICATION_ID = 1;
    public static final String EXTRA_INTERVAL_MS = "interval_ms";
    public static final String EXTRA_MODE = "mode"; // "deployment" | "trip" | "client"

    public static volatile boolean isRunning = false;

    // Defaults: deployment = 5 min, active trip = 5 s
    private static final long DEFAULT_DEPLOYMENT_INTERVAL = 300000L;
    private static final long DEFAULT_TRIP_INTERVAL = 5000L;

    private long locationIntervalMs = DEFAULT_DEPLOYMENT_INTERVAL;
    private String trackingMode = "deployment";

    private FusedLocationProviderClient fusedLocationClient;
    private LocationCallback locationCallback;
    private Handler handler;
    private Runnable broadcastRunnable;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);
        handler = new Handler(Looper.getMainLooper());
        setupLocationCallback();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            locationIntervalMs = intent.getLongExtra(EXTRA_INTERVAL_MS, DEFAULT_DEPLOYMENT_INTERVAL);
            trackingMode = intent.getStringExtra(EXTRA_MODE) != null
                ? intent.getStringExtra(EXTRA_MODE) : "deployment";
        }
        isRunning = true;
        Notification notification = createNotification();
        startForeground(NOTIFICATION_ID, notification);
        // Remove existing updates and restart with new interval (handles interval changes mid-session)
        if (fusedLocationClient != null && locationCallback != null) {
            fusedLocationClient.removeLocationUpdates(locationCallback);
        }
        startLocationUpdates();
        return START_STICKY;
    }

    private void setupLocationCallback() {
        locationCallback = new LocationCallback() {
            @Override
            public void onLocationResult(LocationResult locationResult) {
                if (locationResult == null) return;
                
                for (Location location : locationResult.getLocations()) {
                    broadcastLocation(location);
                }
            }
        };
    }

    private void startLocationUpdates() {
        LocationRequest locationRequest = new LocationRequest.Builder(
            Priority.PRIORITY_HIGH_ACCURACY,
            locationIntervalMs
        ).build();

        try {
            fusedLocationClient.requestLocationUpdates(
                locationRequest,
                locationCallback,
                Looper.getMainLooper()
            );
        } catch (SecurityException e) {
            e.printStackTrace();
        }
    }

    private void broadcastLocation(Location location) {
        Intent intent = new Intent("com.ambulink.LOCATION_UPDATE");
        // Android 14 (targetSdk 34) drops/curtails IMPLICIT broadcasts. Make this an
        // explicit same-app broadcast so the GPSModule receiver reliably gets every
        // fix — without this, the service runs but no location reaches JS, so the
        // ambulance never appears on the fleet map.
        intent.setPackage(getPackageName());
        intent.putExtra("latitude", location.getLatitude());
        intent.putExtra("longitude", location.getLongitude());
        intent.putExtra("accuracy", location.getAccuracy());
        intent.putExtra("speed", location.getSpeed());
        intent.putExtra("bearing", location.getBearing());
        intent.putExtra("timestamp", location.getTime());
        sendBroadcast(intent);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "GPS Tracking",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Tracking your location for ambulance dispatch");
            NotificationManager manager = getSystemService(NotificationManager.class);
            manager.createNotificationChannel(channel);
        }
    }

    private Notification createNotification() {
        Intent notificationIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            0,
            notificationIntent,
            PendingIntent.FLAG_IMMUTABLE
        );

        String title = "AMBULINK Active";
        String text;
        if ("trip".equals(trackingMode)) {
            text = "Active trip — sending live location";
        } else if ("client".equals(trackingMode)) {
            text = "Emergency session active — tracking your location";
        } else {
            text = "Deployed — sending live location";
        }

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .build();
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        super.onDestroy();
        if (fusedLocationClient != null && locationCallback != null) {
            fusedLocationClient.removeLocationUpdates(locationCallback);
        }
        if (handler != null && broadcastRunnable != null) {
            handler.removeCallbacks(broadcastRunnable);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
