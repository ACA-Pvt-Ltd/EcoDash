import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { videoThumbnail } from '@/utils/media';

interface Props {
  uri: string;
  /** Size of the slide, matching the carousel's image slides. */
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
}

/**
 * A carousel slide for an offer video: shows a still frame with a play button,
 * and plays the video full screen with the system controls when tapped.
 */
export default function OfferVideoSlide({ uri, style, iconSize = 56 }: Props) {
  const [playing, setPlaying] = useState(false);
  const thumbnail = videoThumbnail(uri);

  return (
    <View style={style}>
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={0.85}
        onPress={() => setPlaying(true)}
        accessibilityRole="button"
        accessibilityLabel="Play video"
      >
        {thumbnail ? (
          <Image source={{ uri: thumbnail }} style={styles.thumbnail} />
        ) : (
          <View style={[styles.thumbnail, styles.noThumbnail]} />
        )}
        <View style={styles.overlay}>
          <Ionicons name="play-circle" size={iconSize} color="rgba(255,255,255,0.9)" />
        </View>
      </TouchableOpacity>

      <Modal
        visible={playing}
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={() => setPlaying(false)}
        statusBarTranslucent
      >
        {/* Mounted only while open, so the carousel never downloads the video */}
        {playing && <Player uri={uri} onClose={() => setPlaying(false)} />}
      </Modal>
    </View>
  );
}

function Player({ uri, onClose }: { uri: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(uri, p => p.play());
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  return (
    <View style={styles.player}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{ enable: true }}
      />
      {status === 'loading' && (
        <View style={styles.center} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
      {status === 'error' && (
        <View style={styles.center} pointerEvents="none">
          <Ionicons name="alert-circle-outline" size={48} color="#fff" />
          <Text style={styles.errorText}>This video can&apos;t be played right now.</Text>
        </View>
      )}
      <TouchableOpacity
        style={[styles.close, { top: insets.top + 12 }]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close video"
        hitSlop={12}
      >
        <Ionicons name="close" size={26} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbnail: { width: '100%', height: '100%', resizeMode: 'cover' },
  noThumbnail: { backgroundColor: '#1a1a1a' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  player: { flex: 1, backgroundColor: '#000' },
  center: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errorText: { color: '#fff', fontSize: 15, marginTop: 12, textAlign: 'center' },
  close: {
    position: 'absolute',
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
