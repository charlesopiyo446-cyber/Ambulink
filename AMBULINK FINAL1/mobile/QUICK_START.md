# AMBULINK Mobile App - Quick Start Guide

## 🚀 Get Started in 5 Minutes

### Prerequisites
- Node.js >= 20
- Android Studio
- JDK 17
- Android SDK (API 24+)

---

## 📦 Installation

```bash
# 1. Install dependencies
npm install

# 2. Link native modules
npx react-native link

# 3. Create environment file
cp .env.example .env
```

---

## ⚙️ Configuration

### 1. Google Maps API Key
Edit `.env`:
```env
GOOGLE_MAPS_API_KEY=your_key_here
```

Or edit `android/gradle.properties`:
```properties
GOOGLE_MAPS_API_KEY=your_key_here
```

### 2. Firebase Setup
1. Download `google-services.json` from Firebase Console
2. Replace `android/app/google-services.json`

---

## 🏃 Run the App

```bash
# Start Metro bundler
npm start

# In another terminal, run on Android
npm run android

# Or use React Native CLI
npx react-native run-android
```

---

## 🔧 Common Commands

```bash
# Clean build
cd android && ./gradlew clean && cd ..

# Rebuild
npx react-native run-android

# View logs
npx react-native log-android

# Run tests
npm test

# Lint code
npm run lint

# Type check
npx tsc --noEmit
```

---

## 📱 Test on Physical Device

```bash
# Enable USB debugging on device
# Connect device via USB

# Check device is connected
adb devices

# Run on device
npx react-native run-android --device
```

---

## 🏗️ Build Release APK

```bash
cd android
./gradlew assembleRelease

# APK location:
# android/app/build/outputs/apk/release/app-release.apk
```

---

## 🐛 Troubleshooting

### Metro bundler issues
```bash
npm start -- --reset-cache
```

### Build errors
```bash
cd android
./gradlew clean
cd ..
npx react-native run-android
```

### Native module not found
```bash
npx react-native link
cd android && ./gradlew clean && cd ..
npx react-native run-android
```

### Permission errors
Check `android/app/src/main/AndroidManifest.xml` has all permissions

---

## 📚 Project Structure

```
mobile/
├── android/              # Android native code
│   ├── app/
│   │   ├── src/main/
│   │   │   ├── java/com/ambulink/  # Java modules
│   │   │   ├── res/                # Resources
│   │   │   └── AndroidManifest.xml
│   │   └── build.gradle
│   └── build.gradle
├── src/
│   ├── components/       # Reusable UI components
│   ├── screens/          # Screen components
│   ├── navigation/       # Navigation config
│   ├── services/         # API, GPS, Firebase
│   ├── hooks/            # Custom hooks
│   ├── redux/            # State management
│   └── utils/            # Utilities
├── App.tsx               # Root component
├── index.js              # Entry point
└── package.json          # Dependencies
```

---

## 🎯 Key Features

### SOS Button
- 2-second hold to activate
- 3-second confirmation dialog
- Automatic ambulance dispatch

### Real-Time Tracking
- Live ambulance location
- ETA calculations
- Route display

### Background GPS
- Foreground service
- 5-second intervals (active)
- 15-second intervals (available)

### Offline Support
- SQLite queue
- Auto-sync when online

---

## 📖 Documentation

- **README.md** - Overview
- **FINAL_STATUS.md** - Complete status
- **VERIFICATION_COMPLETE.md** - Verification report
- **ANDROID_IMPLEMENTATION_COMPLETE.md** - Android details

---

## 🆘 Need Help?

### Check Documentation
1. Read FINAL_STATUS.md for complete overview
2. Check VERIFICATION_COMPLETE.md for technical details
3. Review ANDROID_IMPLEMENTATION_COMPLETE.md for native modules

### Common Issues
- **Build fails**: Run `cd android && ./gradlew clean`
- **Metro issues**: Run `npm start -- --reset-cache`
- **Module not found**: Run `npx react-native link`

---

**Ready to build? Run `npm run android` and start coding!** 🚀
