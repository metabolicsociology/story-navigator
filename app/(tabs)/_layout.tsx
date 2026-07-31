import * as Notifications from 'expo-notifications';
import { Tabs, router } from 'expo-router';
import React, { useEffect } from 'react';

import { HapticTab } from '@/components/haptic-tab';
import { ReloadTabButton } from '@/components/ReloadTabButton';
import { tabForStory } from '@/constants/maps';
import { Colors } from '@/constants/theme';
import { stories } from '@/data/stories';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { triggerReload } from '@/reloadBus';
import { Image } from 'react-native';

export default function TabLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const storyId = response.notification.request.content.data?.storyId as string | undefined;
      if (!storyId) return;
      const story = stories.find((s) => s.id === storyId);
      if (!story) return;
      const tab = tabForStory(story);
      router.push({ pathname: `/${tab}`, params: { openStory: story.id } });
    });
    return () => sub.remove();
  }, []);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors[colorScheme ?? 'light'].tint,
        headerShown: false,
        tabBarButton: HapticTab,
      }}>
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color }) => (
            <Image
              source={require('@/assets/images/tab-history.png')}
              style={{ width: 28, height: 28, tintColor: color }}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="reload"
        options={{
          title: 'Reload',
          tabBarIcon: ({ color }) => (
            <Image
              source={require('@/assets/images/tab-reload.png')}
              style={{ width: 26, height: 26, tintColor: color }}
            />
          ),
          tabBarButton: (props) => <ReloadTabButton {...props} />,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            triggerReload();
          },
        }}
      />
      <Tabs.Screen
        name="geology"
        options={{
          title: 'Geology',
          tabBarIcon: ({ color }) => (
            <Image
              source={require('@/assets/images/tab-geology.png')}
              style={{ width: 28, height: 28, tintColor: color }}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          href: null, // hides this from the tab bar entirely
        }}
      />
    </Tabs>
  );
}