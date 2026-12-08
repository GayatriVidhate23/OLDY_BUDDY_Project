import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../theme';

interface ElderBottomNavProps {
  currentTab: 'talk' | 'reminders' | 'chat' | 'family' | 'care';
}

export function ElderBottomNav({ currentTab }: ElderBottomNavProps) {
  const router = useRouter();

  const tabs = [
    { key: 'talk', label: 'Talk', icon: '🎙️', route: '/(elder)/buddy' as const },
    { key: 'reminders', label: 'Reminders', icon: '📅', route: '/(elder)/reminders' as const },
    { key: 'chat', label: 'Chat', icon: '💬', route: '/(elder)/messages' as const },
    { key: 'family', label: 'Family', icon: '📞', route: '/(elder)/family' as const },
    { key: 'care', label: 'Care', icon: '🤲', route: '/(elder)/food' as const },
  ];

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = currentTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tabButton, isActive && styles.tabButtonActive]}
            onPress={() => {
              if (!isActive) {
                router.replace(tab.route as any);
              }
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.tabIcon}>{tab.icon}</Text>
            <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderTopColor: '#EBE7DE',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  tabButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 16,
    minWidth: 58,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.primaryLight,
  },
  tabIcon: {
    fontSize: 20,
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  tabLabelActive: {
    fontWeight: '700',
    color: theme.colors.primary,
  },
});
