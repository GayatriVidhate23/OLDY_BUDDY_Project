import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../theme';

interface ElderSosButtonProps {
  title?: string;
  subtitle?: string;
  onPress?: () => void;
}

export function ElderSosButton({ 
  title = "I Need Help", 
  subtitle = "Alerts your caregiver immediately",
  onPress 
}: ElderSosButtonProps) {
  const router = useRouter();

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity 
        style={styles.button}
        onPress={onPress || (() => router.push('/(elder)/sos'))}
        activeOpacity={0.85}
      >
        <Text style={styles.starIcon}>✱</Text>
        <Text style={styles.title}>{title}</Text>
      </TouchableOpacity>
      {subtitle ? (
        <Text style={styles.subtitle}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    marginVertical: 14,
  },
  button: {
    backgroundColor: '#B91C1C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 28,
    borderRadius: 30,
    width: '100%',
    shadowColor: '#B91C1C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
    gap: 12,
  },
  starIcon: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 8,
    textAlign: 'center',
  },
});
