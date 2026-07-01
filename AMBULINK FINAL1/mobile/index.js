import 'react-native-gesture-handler';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import messaging from '@react-native-firebase/messaging';
import { ensureEmergencyChannel } from './src/services/alarmService';

// Register background handler. The backend sends a `notification` payload, so the
// OS auto-displays the push in the background/locked state and plays the channel
// sound — we just make sure the emergency siren channel EXISTS so that sound is the
// ambulance siren (not the default tone), even for the first emergency after a
// fresh install. The full-screen Accept/Decline alert + in-app siren take over when
// the user taps the notification and the app comes to the foreground.
messaging().setBackgroundMessageHandler(async remoteMessage => {
  const data = remoteMessage?.data || {};
  if (data.action === 'dispatch_request' || data.action === 'scheduled_booking' || data.criticality === 'critical') {
    await ensureEmergencyChannel().catch(() => {});
  }
});

AppRegistry.registerComponent(appName, () => App);
