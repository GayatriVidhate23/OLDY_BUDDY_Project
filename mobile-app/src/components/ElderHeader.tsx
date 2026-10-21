import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { theme } from '../theme';
import { useRouter } from 'expo-router';

interface ElderHeaderProps {
  onPressProfile?: () => void;
  onPressSpeaker?: () => void;
  isSpeaking?: boolean;
}

export function ElderHeader({ onPressProfile, onPressSpeaker, isSpeaking = false }: ElderHeaderProps) {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <View style={styles.left}>
        <View style={styles.logoBadge}>
          <Text style={styles.logoEmoji}>👵</Text>
        </View>
        <View style={styles.titleCol}>
          <Text style={styles.brandTitle}>Oldy Buddy</Text>
          <Text style={styles.brandSubtitle}>Companion Home</Text>
        </View>
      </View>

      <View style={styles.right}>
        <TouchableOpacity 
          style={styles.speakerButton} 
          onPress={onPressSpeaker}
          activeOpacity={0.7}
        >
          <Text style={styles.speakerIcon}>🔊</Text>
          <View style={[styles.statusDot, isSpeaking && styles.statusDotActive]} />
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.profileButton}
          onPress={onPressProfile || (() => router.push('/(elder)/profile'))}
          activeOpacity={0.7}
        >
          <Text style={styles.profileIcon}>👤</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: theme.colors.background,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FDE68A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoEmoji: {
    fontSize: 20,
  },
  titleCol: {
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.text,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: -2,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  speakerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1EFE9',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    gap: 6,
  },
  speakerIcon: {
    fontSize: 16,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F97316',
  },
  statusDotActive: {
    backgroundColor: '#22C55E',
  },
  profileButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0D4744',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileIcon: {
    fontSize: 16,
    color: '#FFFFFF',
  },
});
