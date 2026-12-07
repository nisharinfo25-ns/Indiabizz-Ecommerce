import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '@/lib/theme';

export function ZoomImageModal({
  uri,
  visible,
  onClose,
}: {
  uri: string | null;
  visible: boolean;
  onClose: () => void;
}) {
  const [zoomed, setZoomed] = useState(false);

  if (!uri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.topBar}>
          <Pressable onPress={() => setZoomed((z) => !z)} style={styles.btn}>
            <Text style={styles.btnText}>{zoomed ? '1x Fit' : '2x Zoom'}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.btn}>
            <Text style={styles.btnText}>Close</Text>
          </Pressable>
        </View>
        <ScrollView
          style={{ flex: 1, width: '100%' }}
          contentContainerStyle={styles.scrollContent}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          horizontal={zoomed}
        >
          <Image
            source={{ uri }}
            resizeMode="contain"
            style={zoomed ? styles.zoomedImage : styles.fitImage}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.96)',
    paddingTop: 40,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  btn: {
    borderWidth: 1,
    borderColor: COLORS.primaryGold,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: COLORS.cardBg,
  },
  btnText: {
    color: COLORS.primaryGold,
    fontWeight: '600',
    fontSize: 13,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fitImage: {
    width: '96%',
    height: '82%',
  },
  zoomedImage: {
    width: 900,
    height: 1100,
  },
});
