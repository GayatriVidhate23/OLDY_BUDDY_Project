import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { BigButton } from '../../components/BigButton';
import { useAuth } from '../../store/auth';
import { useTranslation } from '../../i18n';
import { fetchApi } from '../../services/api';

interface DailyActivity {
  id: number;
  activity_type: string;
  description: string;
  status: string;
  timestamp: string;
}

export default function ElderHomeScreen() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  
  const [currentTime, setCurrentTime] = useState(new Date());
  const [activeSOS, setActiveSOS] = useState<any | null>(null);
  const [cancellingSOS, setCancellingSOS] = useState(false);
  const [activities, setActivities] = useState<DailyActivity[]>([]);
  const [updatingActId, setUpdatingActId] = useState<number | null>(null);

  const elderId = user?.id;

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!elderId) return;
    checkActiveAlerts();
    loadDailyActivities();
    const interval = setInterval(() => {
      checkActiveAlerts();
      loadDailyActivities();
    }, 4000); // Check SOS and sync status every 4s
    return () => clearInterval(interval);
  }, [elderId]);

  const checkActiveAlerts = async () => {
    if (!elderId) return;
    try {
      const alerts = await fetchApi(`/v1/elders/${elderId}/alerts?status=open`);
      const emergency = alerts.find((a: any) => a.severity === 'EMERGENCY' || a.title?.toLowerCase().includes('emergency'));
      setActiveSOS(emergency || null);
    } catch (e) {
      // Ignore poll errors
    }
  };

  const loadDailyActivities = async () => {
    if (!elderId) return;
    try {
      const data = await fetchApi(`/v1/elders/${elderId}/activities`);
      // Sort or filter recent/today activities
      setActivities(data || []);
    } catch (e) {
      // Ignore poll errors
    }
  };

  const handleUpdateActivity = async (activityId: number, newStatus: string) => {
    if (!elderId) return;
    setUpdatingActId(activityId);
    try {
      await fetchApi(`/v1/elders/${elderId}/activities/${activityId}?status=${newStatus}`, {
        method: 'PUT',
      });
      await loadDailyActivities();
    } catch (e) {
      console.log('Error updating activity', e);
    } finally {
      setUpdatingActId(null);
    }
  };

  const handleCancelSOS = async () => {
    if (!activeSOS) return;
    setCancellingSOS(true);
    try {
      await fetchApi(`/v1/alerts/${activeSOS.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ safe: true }),
      });
      setActiveSOS(null);
    } catch (e) {
      console.log('Error cancelling SOS', e);
    } finally {
      setCancellingSOS(false);
    }
  };

  const timeString = currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateString = currentTime.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  // Today's prominent routine items (e.g. Walk at 4 PM)
  const routineTasks = activities.filter(a => 
    a.activity_type === 'WALK' || a.activity_type === 'ROUTINE' || a.activity_type === 'REMINDER'
  ).slice(0, 4);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <TouchableOpacity style={styles.profileBtn} onPress={() => router.push('/(elder)/profile')}>
        <Text style={styles.profileBtnText} allowFontScaling={true}>Profile</Text>
      </TouchableOpacity>
      
      <View style={styles.header}>
        <Text style={styles.greeting} allowFontScaling={true}>
          {t('hello')}, {user?.full_name?.split(' ')[0] || 'Sunita'}
        </Text>
        <Text style={styles.time} allowFontScaling={true}>{timeString}</Text>
        <Text style={styles.date} allowFontScaling={true}>{dateString}</Text>
      </View>

      {/* Active SOS Banner if triggered */}
      {activeSOS && (
        <View style={styles.sosAlertBanner}>
          <Text style={styles.sosAlertTitle}>🚨 Help Requested</Text>
          <Text style={styles.sosAlertSubtitle}>
            Your caregiver and family have been notified. Please stay calm, help is on the way.
          </Text>
          <TouchableOpacity 
            style={styles.cancelSOSBtn} 
            onPress={handleCancelSOS}
            disabled={cancellingSOS}
          >
            {cancellingSOS ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.cancelSOSText}>I am Safe — Cancel Alert</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* AI Voice Buddy Companion Banner (Anti-Loneliness) */}
      <TouchableOpacity 
        style={styles.voiceBuddyCard}
        onPress={() => router.push('/(elder)/buddy' as any)}
        activeOpacity={0.88}
      >
        <View style={styles.voiceBuddyIconContainer}>
          <Text style={styles.voiceBuddyEmoji}>🎙️</Text>
        </View>
        <View style={styles.voiceBuddyInfo}>
          <Text style={styles.voiceBuddyTitle}>Talk to Oldy Buddy (AI Friend)</Text>
          <Text style={styles.voiceBuddySub}>
            Feeling lonely or want to chat? Tap to speak in Hindi or English.
          </Text>
          <View style={styles.voiceBuddyBadge}>
            <Text style={styles.voiceBuddyBadgeText}>✨ Your 24/7 Caring Companion</Text>
          </View>
        </View>
      </TouchableOpacity>

      {/* Today's Schedule & Routine Interactive Section */}
      <View style={styles.scheduleCard}>
        <View style={styles.scheduleHeader}>
          <Text style={styles.scheduleTitle}>📅 My Schedule & Routine</Text>
          <TouchableOpacity onPress={() => router.push('/(elder)/status' as any)}>
            <Text style={styles.seeAllLink}>View All ›</Text>
          </TouchableOpacity>
        </View>

        {routineTasks.length === 0 ? (
          <Text style={styles.emptySchedule}>No scheduled routines for today.</Text>
        ) : (
          routineTasks.map((item) => {
            const isCompleted = item.status === 'COMPLETED';
            const isMissed = item.status === 'MISSED' || item.status === 'NOT_GONE';
            const isWalk = item.activity_type === 'WALK' || item.description?.toLowerCase().includes('walk');

            return (
              <View 
                key={item.id} 
                style={[
                  styles.taskRow, 
                  isCompleted ? styles.taskRowDone : isMissed ? styles.taskRowMissed : {}
                ]}
              >
                <View style={styles.taskInfo}>
                  <Text style={styles.taskIcon}>
                    {isWalk ? '🚶‍♂️' : item.activity_type === 'REMINDER' ? '💊' : '🌅'}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.taskDesc, isCompleted ? styles.taskDescDone : {}]}>
                      {item.description}
                    </Text>
                    <Text style={styles.taskStatusText}>
                      {isCompleted ? '✅ Completed' : isMissed ? '❌ Missed / Not Done' : '⏳ Scheduled for Today'}
                    </Text>
                  </View>
                </View>

                {/* 1-Tap Elder Interaction for Live Sync with Caregiver */}
                <View style={styles.taskActions}>
                  {updatingActId === item.id ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : !isCompleted ? (
                    <>
                      <TouchableOpacity 
                        style={styles.doneBtn}
                        onPress={() => handleUpdateActivity(item.id, 'COMPLETED')}
                      >
                        <Text style={styles.doneBtnText}>I Did This! ✅</Text>
                      </TouchableOpacity>
                      {!isMissed && (
                        <TouchableOpacity 
                          style={styles.skipBtn}
                          onPress={() => handleUpdateActivity(item.id, 'MISSED')}
                        >
                          <Text style={styles.skipBtnText}>Can't Go</Text>
                        </TouchableOpacity>
                      )}
                    </>
                  ) : (
                    <TouchableOpacity 
                      style={styles.undoBtn}
                      onPress={() => handleUpdateActivity(item.id, 'PENDING')}
                    >
                      <Text style={styles.undoBtnText}>Undo</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Main Action Buttons */}
      <View style={styles.buttonContainer}>
        <BigButton 
          title="Family Messages & Chat" 
          onPress={() => router.push('/(elder)/messages' as any)} 
        />

        <BigButton 
          title="Daily Health & Routine" 
          onPress={() => router.push('/(elder)/status' as any)} 
          variant="secondary"
        />

        <BigButton 
          title="My Reminders" 
          onPress={() => router.push('/(elder)/reminders')} 
          variant="secondary"
        />

        <BigButton 
          title="Emergency Contacts" 
          onPress={() => router.push('/(elder)/family')} 
          variant="secondary"
        />

        <BigButton 
          title="I Need Help (SOS)" 
          onPress={() => router.push('/(elder)/sos')} 
          variant="danger" 
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.lg,
    paddingTop: theme.spacing.xxl + 10,
    paddingBottom: theme.spacing.xxl,
  },
  header: {
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
    marginTop: theme.spacing.sm,
  },
  profileBtn: {
    position: 'absolute',
    top: theme.spacing.md,
    right: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.roundness,
    zIndex: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  profileBtnText: {
    ...theme.typography.body,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  greeting: {
    ...theme.typography.h1,
    color: theme.colors.text,
    marginBottom: 4,
    textAlign: 'center',
  },
  time: {
    fontSize: 50,
    fontWeight: 'bold',
    color: theme.colors.primary,
    marginBottom: 2,
    textAlign: 'center',
  },
  date: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  sosAlertBanner: {
    backgroundColor: '#fff1f2',
    borderColor: theme.colors.error,
    borderWidth: 2,
    borderRadius: theme.roundness,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    alignItems: 'center',
  },
  sosAlertTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.error,
    marginBottom: 4,
  },
  sosAlertSubtitle: {
    fontSize: 15,
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
    lineHeight: 20,
  },
  cancelSOSBtn: {
    backgroundColor: theme.colors.error,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: 12,
    borderRadius: theme.roundness,
  },
  cancelSOSText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  voiceBuddyCard: {
    backgroundColor: '#eff6ff',
    borderColor: '#3b82f6',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
  },
  voiceBuddyIconContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#dbeafe',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.md,
  },
  voiceBuddyEmoji: {
    fontSize: 32,
  },
  voiceBuddyInfo: {
    flex: 1,
  },
  voiceBuddyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1e40af',
    marginBottom: 2,
  },
  voiceBuddySub: {
    fontSize: 13,
    color: theme.colors.text,
    lineHeight: 18,
    marginBottom: 6,
  },
  voiceBuddyBadge: {
    backgroundColor: '#bfdbfe',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  voiceBuddyBadgeText: {
    fontSize: 11,
    color: '#1e3a8a',
    fontWeight: '600',
  },
  scheduleCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.roundness,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  scheduleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  scheduleTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  seeAllLink: {
    fontSize: 13,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  emptySchedule: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 10,
  },
  taskRow: {
    backgroundColor: theme.colors.background,
    borderRadius: 12,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  taskRowDone: {
    borderColor: '#10b981',
    backgroundColor: '#ecfdf5',
  },
  taskRowMissed: {
    borderColor: theme.colors.error,
    backgroundColor: '#fff1f2',
  },
  taskInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  taskIcon: {
    fontSize: 24,
    marginRight: 10,
  },
  taskDesc: {
    fontSize: 15,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  taskDescDone: {
    textDecorationLine: 'line-through',
    color: '#059669',
  },
  taskStatusText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  taskActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
    justifyContent: 'flex-end',
  },
  doneBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  doneBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  skipBtn: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  skipBtnText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
  },
  undoBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  undoBtnText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  buttonContainer: {
    gap: theme.spacing.md,
  },
});
