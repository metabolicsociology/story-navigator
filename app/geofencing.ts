import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { stories } from '../data/stories';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Haversine formula: distance in meters between two lat/lng points
function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const alreadyNotified = new Set<string>();

export async function startForegroundGeofencing() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    console.log('Location permission not granted');
    return;
  }

  await Notifications.requestPermissionsAsync();

  console.log('Watching position for', stories.length, 'story points');

  await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.High,
      timeInterval: 5000, // check every 5 seconds
      distanceInterval: 10, // or every 10 meters moved
    },
    (location) => {
      const { latitude, longitude } = location.coords;

      for (const story of stories) {
        const dist = distanceMeters(latitude, longitude, story.lat, story.lng);

        if (dist <= story.radius && !alreadyNotified.has(story.id)) {
          alreadyNotified.add(story.id);
          Notifications.scheduleNotificationAsync({
            content: {
              title: story.name,
              body: 'Tap to hear this story',
            },
            trigger: null,
          });
          console.log('Notified for:', story.name, 'distance:', Math.round(dist), 'm');
        }

        if (dist > story.radius + 20 && alreadyNotified.has(story.id)) {
          // reset once they've moved well outside, so it can trigger again if they return
          alreadyNotified.delete(story.id);
        }
      }
    }
  );
}