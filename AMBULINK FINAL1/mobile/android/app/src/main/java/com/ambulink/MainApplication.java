package com.ambulink;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.graphics.Color;
import android.os.Build;
import com.facebook.react.PackageList;
import com.facebook.react.ReactApplication;
import com.facebook.react.ReactNativeHost;
import com.facebook.react.ReactPackage;
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint;
import com.facebook.react.defaults.DefaultReactNativeHost;
import com.facebook.soloader.SoLoader;
import com.ambulink.modules.ForegroundServicePackage;
import com.ambulink.modules.GPSPackage;
import com.ambulink.modules.SQLitePackage;
import java.util.List;

public class MainApplication extends Application implements ReactApplication {

  private final ReactNativeHost mReactNativeHost =
      new DefaultReactNativeHost(this) {
        @Override
        public boolean getUseDeveloperSupport() {
          return false;
        }

        @Override
        protected List<ReactPackage> getPackages() {
          @SuppressWarnings("UnnecessaryLocalVariable")
          List<ReactPackage> packages = new PackageList(this).getPackages();
          // Add custom native modules
          packages.add(new ForegroundServicePackage());
          packages.add(new GPSPackage());
          packages.add(new SQLitePackage());
          return packages;
        }

        @Override
        protected String getJSMainModuleName() {
          return "index";
        }

        @Override
        protected boolean isNewArchEnabled() {
          return DefaultNewArchitectureEntryPoint.getFabricEnabled();
        }

        @Override
        protected Boolean isHermesEnabled() {
          return BuildConfig.IS_HERMES_ENABLED;
        }
      };

  @Override
  public ReactNativeHost getReactNativeHost() {
    return mReactNativeHost;
  }

  @Override
  public void onCreate() {
    super.onCreate();
    SoLoader.init(this, /* native exopackage */ false);
    if (DefaultNewArchitectureEntryPoint.getFabricEnabled()) {
      DefaultNewArchitectureEntryPoint.load();
    }
    createNotificationChannels();
  }

  private void createNotificationChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

    NotificationManager nm = getSystemService(NotificationManager.class);
    if (nm == null) return;

    // Emergency dispatch channel — high priority, always audible
    NotificationChannel emergency = new NotificationChannel(
      "ambulink_emergency",
      "Emergency Dispatch",
      NotificationManager.IMPORTANCE_HIGH
    );
    emergency.setDescription("Incoming ambulance dispatch requests");
    emergency.enableLights(true);
    emergency.setLightColor(Color.RED);
    emergency.enableVibration(true);
    emergency.setVibrationPattern(new long[]{0, 500, 250, 500});
    nm.createNotificationChannel(emergency);

    // General alerts channel — status updates, system messages
    NotificationChannel general = new NotificationChannel(
      "ambulink_general",
      "General Alerts",
      NotificationManager.IMPORTANCE_DEFAULT
    );
    general.setDescription("Request status updates and general notifications");
    nm.createNotificationChannel(general);
  }
}
