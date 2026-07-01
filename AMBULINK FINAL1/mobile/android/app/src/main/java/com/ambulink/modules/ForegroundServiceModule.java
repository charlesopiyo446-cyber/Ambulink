package com.ambulink.modules;

import android.content.Intent;
import android.os.Build;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.Promise;
import com.ambulink.ForegroundService;

public class ForegroundServiceModule extends ReactContextBaseJavaModule {
    private static final String MODULE_NAME = "ForegroundServiceModule";

    public ForegroundServiceModule(ReactApplicationContext reactContext) {
        super(reactContext);
    }

    @Override
    public String getName() {
        return MODULE_NAME;
    }

    @ReactMethod
    public void startService(int intervalMs, String mode, Promise promise) {
        try {
            Intent serviceIntent = new Intent(getReactApplicationContext(), ForegroundService.class);
            serviceIntent.putExtra(ForegroundService.EXTRA_INTERVAL_MS, (long) intervalMs);
            serviceIntent.putExtra(ForegroundService.EXTRA_MODE, mode != null ? mode : "deployment");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getReactApplicationContext().startForegroundService(serviceIntent);
            } else {
                getReactApplicationContext().startService(serviceIntent);
            }
            promise.resolve("Service started");
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void isRunning(Promise promise) {
        promise.resolve(ForegroundService.isRunning);
    }

    @ReactMethod
    public void stopService(Promise promise) {
        try {
            Intent serviceIntent = new Intent(getReactApplicationContext(), ForegroundService.class);
            getReactApplicationContext().stopService(serviceIntent);
            promise.resolve("Service stopped");
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }
}
