import { MAP_URLS } from '@/constants/maps';
import { stories } from '@/data/stories';
import { startGeofencing } from '@/geofencing';
import { registerReload } from '@/reloadBus';
import { Audio } from 'expo-av';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

const BRIDGE_SCRIPT = `
(function() {
  if (window.__bridgeInstalled) return;
  window.__bridgeInstalled = true;

  var origOpen = window.openStoryPanel;
  if (typeof origOpen === 'function') {
    window.openStoryPanel = function(id) {
      origOpen(id);
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'chapterOpened', id: id }));
    };
  }

  var origClose = window.closeStoryPanel;
  if (typeof origClose === 'function') {
    window.closeStoryPanel = function() {
      origClose();
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'chapterClosed' }));
    };
  }

  var style = document.createElement('style');
  style.innerHTML = \`
    #env-toggle {
      top: 54px !important;
      right: 12px !important;
      max-width: 180px !important;
    }
  \`;
  document.head.appendChild(style);

  var envBody = document.getElementById('env-toggle-body');
  var envArrow = document.getElementById('env-arrow');
  if (envBody) { envBody.style.display = 'none'; }
  if (envArrow) { envArrow.textContent = '▾'; }

  window.onerror = function(message, source, lineno, colno, error) {
  window.ReactNativeWebView.postMessage(JSON.stringify({
    type: 'jsError',
    message: message,
    source: source,
    lineno: lineno,
  }));
};
})();
true;
`;

type MapKey = 'history' | 'geology';

export default function MapScreen({ mapKey }: { mapKey: MapKey }) {
  const webviewRef = useRef<WebView>(null);
  const currentUrl = MAP_URLS[mapKey];
  const { openStory } = useLocalSearchParams<{ openStory?: string }>();
  const pendingStoryId = useRef<string | null>(null);
  const lastLocation = useRef<{ lat: number; lng: number } | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  const [activeStory, setActiveStory] = useState<any>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  async function playStory(story: any) {
    if (soundRef.current) {
      await soundRef.current.unloadAsync();
      soundRef.current = null;
    }

    if (!story.audio) {
      console.log('No audio file for story:', story.id);
      return;
    }

    setIsPlaying(true);
    const { sound } = await Audio.Sound.createAsync(story.audio, { shouldPlay: true });
    soundRef.current = sound;

    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        setIsPlaying(false);
      }
    });
  }

  async function togglePlayPause() {
    if (isPlaying && soundRef.current) {
      await soundRef.current.pauseAsync();
      setIsPlaying(false);
    } else if (soundRef.current) {
      await soundRef.current.playAsync();
      setIsPlaying(true);
    } else if (activeStory) {
      playStory(activeStory);
    }
  }

  async function closeStory() {
    if (soundRef.current) {
      await soundRef.current.stopAsync();
      await soundRef.current.unloadAsync();
      soundRef.current = null;
    }
    setIsPlaying(false);
    setActiveStory(null);
    webviewRef.current?.injectJavaScript(
      `if (typeof closeStoryPanel === 'function') { closeStoryPanel(); } true;`
    );
  }

  function handleWebViewMessage(event: WebViewMessageEvent) {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'chapterOpened') {
        const story = stories.find((s) => s.id === msg.id);
        if (story) {
          setActiveStory(story);
          playStory(story);
        }
      } else if (msg.type === 'chapterClosed') {
        setIsPlaying(false);
        setActiveStory(null);
      } else if (msg.type === 'jsError') {
        console.log('WEBVIEW JS ERROR:', msg.message, 'at', msg.source, 'line', msg.lineno);
      }
    } catch (e) {
      // ignore malformed messages
    }
  }

  // If we were navigated here with ?openStory=<id> (from a tapped notification),
  // try to open it right away (in case this map is already loaded) and also
  // queue it in case the WebView is still loading.
  useEffect(() => {
    if (!openStory) return;
    webviewRef.current?.injectJavaScript(
      `if (typeof openStoryPanel === 'function') { openStoryPanel('${openStory}'); } true;`
    );
    pendingStoryId.current = openStory;
  }, [openStory]);

  useEffect(() => {
    registerReload(() => webviewRef.current?.reload());
    return () => registerReload(null);
  }, []);

  useEffect(() => {
    startGeofencing((lat, lng) => {
      lastLocation.current = { lat, lng };
      webviewRef.current?.injectJavaScript(`
        (function() {
          if (typeof map === 'undefined') return;
          if (!window.__userMarker) {
            window.__userMarker = new mapboxgl.Marker({ color: '#FFEB3B' })
              .setLngLat([${lng}, ${lat}])
              .addTo(map);
          } else {
            window.__userMarker.setLngLat([${lng}, ${lat}]);
          }
        })();
        true;
      `);
    });
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <WebView
        ref={webviewRef}
        source={{ uri: currentUrl }}
        style={{ flex: 1 }}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        scalesPageToFit={false}
        onShouldStartLoadWithRequest={(request) => {
          const isOwnSite = request.url.startsWith('https://metabolicsociology.github.io/');
          if (!isOwnSite) {
            Linking.openURL(request.url);
            return false; // block the WebView from navigating away
          }
          return true; // allow your own site's map pages to load normally
        }}
        onMessage={handleWebViewMessage}
        onLoadEnd={() => {
          webviewRef.current?.injectJavaScript(BRIDGE_SCRIPT);

          if (lastLocation.current) {
            const { lat, lng } = lastLocation.current;
            webviewRef.current?.injectJavaScript(`
              (function() {
                if (typeof map === 'undefined') return;
                if (!window.__userMarker) {
                  window.__userMarker = new mapboxgl.Marker({ color: '#FFEB3B' })
                    .setLngLat([${lng}, ${lat}])
                    .addTo(map);
                } else {
                  window.__userMarker.setLngLat([${lng}, ${lat}]);
                }
              })();
              true;
            `);
          }

          if (pendingStoryId.current) {
            const id = pendingStoryId.current;
            pendingStoryId.current = null;
            setTimeout(() => {
              webviewRef.current?.injectJavaScript(
                `if (typeof openStoryPanel === 'function') { openStoryPanel('${id}'); } true;`
              );
            }, 500);
          }
        }}
      />

      {activeStory && (
        <View style={styles.controls}>
          <TouchableOpacity style={styles.button} onPress={togglePlayPause}>
            <Text style={styles.buttonText}>{isPlaying ? '⏸ Pause' : '▶ Play'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.button, styles.closeButton]} onPress={closeStory}>
            <Text style={styles.buttonText}>✕ Close</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  controls: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  button: {
    flex: 1,
    backgroundColor: '#61CE70',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  closeButton: {
    backgroundColor: '#7EB2B4',
  },
  buttonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 16,
  },
});