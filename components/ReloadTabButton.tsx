import * as Updates from 'expo-updates';
import { Alert, Pressable, PressableProps } from 'react-native';

export function ReloadTabButton(props: PressableProps) {
  async function handleLongPress() {
    if (__DEV__) {
      Alert.alert('Not available', 'Update checking only works in a real build, not in development.');
      return;
    }

    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        Alert.alert('Update found', 'Downloading the latest version…');
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        Alert.alert('Up to date', 'You already have the latest version.');
      }
    } catch (e) {
      Alert.alert('Update check failed', String(e));
    }
  }

  return <Pressable {...props} onLongPress={handleLongPress} />;
}