import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { stories } from './data/stories';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const DEFAULT_NOTIFY_RADIUS_METERS = 75;
const GEOFENCE_TASK = 'story-geofence-task';
const BG_LOCATION_TASK = 'story-bg-location-task';
const NEAREST_COUNT = 20;
const REGISTERED_IDS_KEY = 'registered-geofence-story-ids';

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

function nearestStories(lat: number, lng: number, count: number) {
  return [...stories]
    .map((s) => ({ story: s, dist: distanceMeters(lat, lng, s.lat, s.lng) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, count)
    .map((s) => s.story);
}

async function registerRegionsIfChanged(lat: number, lng: number) {
  const nearest = nearestStories(lat, lng, NEAREST_COUNT);
  const newIds = nearest.map((s) => s.id).sort().join(',');

  const stored = await AsyncStorage.getItem(REGISTERED_IDS_KEY);
  if (stored === newIds) {
    return; // nearest 20 hasn't changed — skip re-registering
  }

  const regions = nearest.map((story) => ({
    identifier: story.id,
    latitude: story.lat,
    longitude: story.lng,
    radius: story.radius ?? DEFAULT_NOTIFY_RADIUS_METERS,
    notifyOnEnter: true,
    notifyOnExit: false,
  }));

  await Location.startGeofencingAsync(GEOFENCE_TASK, regions);
  await AsyncStorage.setItem(REGISTERED_IDS_KEY, newIds);
  console.log('Re-registered nearest', regions.length, 'story geofences');
}

const alreadyNotified = new Set<string>();

// Fires when the user enters one of the currently-registered regions
TaskManager.defineTask(GEOFENCE_TASK, ({ data, error }) => {
  if (error) {
    console.log('Geofencing task error:', error);
    return;
  }
  if (data) {
    const { eventType, region } = data as any;
    if (eventType === Location.GeofencingEventType.Enter) {
      const story = stories.find((s) => s.id === region.identifier);
      if (story) {
        Notifications.scheduleNotificationAsync({
          content: {
            title: 'You are near a story',
            body: story.name,
            data: { storyId: story.id },
          },
          trigger: null,
        });
        console.log('Background geofence entered:', story.name);
      }
    }
  }
});

// Fires periodically in the background — recalculates the nearest 20 stories
TaskManager.defineTask(BG_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.log('Background location task error:', error);
    return;
  }
  if (data) {
    const { locations } = data as any;
    const latest = locations?.[locations.length - 1];
    if (latest) {
      await registerRegionsIfChanged(latest.coords.latitude, latest.coords.longitude);
    }
  }
});

export async function startGeofencing(onLocationUpdate?: (lat: number, lng: number) => void) {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    console.log('Location permission not granted');
    return;
  }

  await Notifications.requestPermissionsAsync();

  const bg = await Location.requestBackgroundPermissionsAsync();

  if (bg.status === 'granted') {
    console.log('"Always" permission granted — using dynamic background geofencing');

    // Initial registration based on current position, so coverage starts immediately
    const initialLocation = await Location.getCurrentPositionAsync({});
    await registerRegionsIfChanged(
      initialLocation.coords.latitude,
      initialLocation.coords.longitude
    );

    // Periodically re-check position in the background to keep the nearest 20 current
    await Location.startLocationUpdatesAsync(BG_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 5 * 60 * 1000, // every 5 minutes
      distanceInterval: 300, // or every 300 meters moved, whichever comes first
      showsBackgroundLocationIndicator: false,
    });

    // Still watch position while the app is open, for the on-screen map marker
    await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 },
      (location) => {
        onLocationUpdate?.(location.coords.latitude, location.coords.longitude);
      }
    );
  } else {
    console.log('Only "While Using" permission granted — falling back to foreground-only geofencing');

    await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 },
      (location) => {
        const { latitude, longitude } = location.coords;
        onLocationUpdate?.(latitude, longitude);

        for (const story of stories) {
          const radius = story.radius ?? DEFAULT_NOTIFY_RADIUS_METERS;
          const dist = distanceMeters(latitude, longitude, story.lat, story.lng);

          if (dist <= radius && !alreadyNotified.has(story.id)) {
            alreadyNotified.add(story.id);
            Notifications.scheduleNotificationAsync({
              content: {
                title: 'You are near a story',
                body: story.name,
                data: { storyId: story.id },
              },
              trigger: null,
            });
            console.log('Foreground notify:', story.name, 'distance:', Math.round(dist), 'm');
          }

          if (dist > radius + 20 && alreadyNotified.has(story.id)) {
            alreadyNotified.delete(story.id);
          }
        }
      }
    );
  }
}