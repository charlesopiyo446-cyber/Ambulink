# AMBULINK Mobile App

Emergency ambulance dispatch system mobile application for Android.

## Features

- **SOS Emergency Button** - 2-second hold-to-confirm emergency request
- **Real-Time Tracking** - Live ambulance location updates via Firebase
- **Background GPS** - Continuous location broadcasting for drivers
- **Offline Queue** - SQLite-based queue for offline requests
- **Push Notifications** - FCM integration for instant alerts
- **Role-Based Access** - Client, Driver, Admin, and Fleet Manager roles
- **Secure Authentication** - JWT with OTP verification

## Tech Stack

- React Native 0.74
- TypeScript
- Redux Toolkit + RTK Query
- React Navigation
- Firebase (Realtime Database, Cloud Messaging)
- Google Maps
- React Native Keychain (secure storage)

## Prerequisites

- Node.js >= 20
- Android Studio
- JDK 17
- Android SDK (API 24+)

## Installation

```bash
# Install dependencies
npm install

# Link native modules
npx react-native link

# Run on Android
npx react-native run-android
```

## Configuration

1. Create `.env` file from `.env.example`
2. Add Google Maps API key
3. Download `google-services.json` from Firebase Console
4. Place in `android/app/google-services.json`

## Project Structure

```
src/
├── navigation/     # Navigation configuration
├── screens/        # Screen components
├── components/     # Reusable components
├── services/       # API, GPS, Firebase services
├── hooks/          # Custom React hooks
├── redux/          # State management
├── utils/          # Utilities and helpers
└── assets/         # Images and resources
```

## Development

```bash
# Start Metro bundler
npm start

# Run on Android
npm run android

# Run tests
npm test

# Lint code
npm run lint
```

## Build

```bash
# Build release APK
cd android
./gradlew assembleRelease

# APK location: android/app/build/outputs/apk/release/app-release.apk
```

## Key Features Implementation

### SOS Button
- 2-second hold-to-confirm
- 3-second confirmation dialog
- Automatic ambulance dispatch

### Real-Time Tracking
- Firebase Realtime Database subscriptions
- Live ambulance location updates
- ETA calculations

### Background GPS
- Android Foreground Service
- 5-second intervals for active trips
- 15-second intervals for available drivers

### Offline Support
- SQLite queue for offline requests
- Automatic sync when online
- Network status monitoring

## License

Proprietary - AMBULINK System
