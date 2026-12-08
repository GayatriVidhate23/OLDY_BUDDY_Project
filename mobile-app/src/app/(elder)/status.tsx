import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';

interface ActivityItem {
  id: number;
  activity_type: string;
  description: string;
  status: string;
  timestamp: string;
}

export default function ElderStatusScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const elderId = user?.id;

  const [statusData, setStatusData] = useState<any>(null);
  const [profileData, setProfileData] = useState<any>(null);
  const [reminders, setReminders] = useState<any[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  useEffect(() => {
    if (!elderId) return;
    loadData();
    const interval = setInterval(() => {
      loadData(false);
    }, 4000);
    return () => clearInterval(interval);
  }, [elderId]);

  const loadData = async (showLoading = true) => {
    if (!elderId) return;
    if (showLoading) setLoading(true);
    try {
      const [status, profile, rems, acts] = await Promise.all([
        fetchApi(`/v1/elders/${elderId}/status`).catch(() => null),
        fetchApi(`/v1/elders/${elderId}`).catch(() => null),
        fetchApi(`/v1/elders/${elderId}/reminders`).catch(() => []),
        fetchApi(`/v1/elders/${elderId}/activities`).catch(() => []),
      ]);
      setStatusData(status);
      setProfileData(profile);
      setReminders(rems || []);
      setActivities(acts || []);
    } catch (e) {
      console.log('Error loading elder status', e);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleUpdateStatus = async (actId: number, newStatus: string) => {
    setUpdatingId(actId);
    try {
      await fetchApi(`/v1/elders/${elderId}/activities/${actId}?status=${newStatus}`, {
        method: 'PUT',
      });
      await loadData(false);
    } catch (e) {
      console.log('Error updating activity', e);
    } finally {
      setUpdatingId(null);
    }
  };

  const getStatusColor = (s: string) => {
    switch (s?.toLowerCase()) {
      case 'emergency':
      case 'sos':
        return theme.colors.error;
      case 'warning':
        return '#f59e0b';
      case 'normal':
        return '#10b981';
      default:
        return theme.colors.primary;
    }
  };

  const vitals = profileData?.preferences?.demo_vitals || {};

  const dailyTasks = activities.filter(a => 
    a.activity_type === 'WALK' || a.activity_type === 'ROUTINE' || a.activity_type === 'REMINDER'
  );

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Daily Health & Routine</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <>
          {/* Status Headline */}
          <View style={[styles.statusCard, { borderLeftColor: getStatusColor(statusData?.status) }]}>
            <Text style={styles.statusLabel}>Overall Well-Being Status</Text>
            <Text style={[styles.statusTitle, { color: getStatusColor(statusData?.status) }]}>
              {statusData?.status || 'Good'}
            </Text>
            <Text style={styles.statusHeadline}>
              {statusData?.headline || "You're doing great today!"}
            </Text>
          </View>

          {/* Today's Schedule & Routine Tasks (With Live Sync to Caregiver) */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>🚶‍♂️ Today's Schedule & Walks</Text>
            <Text style={styles.sectionSubtitle}>
              Tap 'Done' when completed — your caregiver will see updates immediately.
            </Text>

            {dailyTasks.length === 0 ? (
              <Text style={styles.emptyText}>No routine tasks scheduled for today.</Text>
            ) : (
              dailyTasks.map((task) => {
                const isCompleted = task.status === 'COMPLETED';
                const isMissed = task.status === 'MISSED' || task.status === 'NOT_GONE';
                const isWalk = task.activity_type === 'WALK' || task.description?.toLowerCase().includes('walk');

                return (
                  <View 
                    key={task.id} 
                    style={[
                      styles.taskRow,
                      isCompleted ? styles.taskRowDone : isMissed ? styles.taskRowMissed : {}
                    ]}
                  >
                    <View style={styles.taskInfoRow}>
                      <Text style={styles.taskIcon}>{isWalk ? '🚶‍♂️' : '💊'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.taskTitle, isCompleted ? styles.taskTitleDone : {}]}>
                          {task.description}
                        </Text>
                        <Text style={styles.taskStatusText}>
                          Status: {isCompleted ? '✅ Completed' : isMissed ? '❌ Missed / Cannot Go' : '⏳ Scheduled'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.taskBtnRow}>
                      {updatingId === task.id ? (
                        <ActivityIndicator size="small" color={theme.colors.primary} />
                      ) : !isCompleted ? (
                        <>
                          <TouchableOpacity 
                            style={styles.doneBtn}
                            onPress={() => handleUpdateStatus(task.id, 'COMPLETED')}
                          >
                            <Text style={styles.doneBtnText}>I Did This! ✅</Text>
                          </TouchableOpacity>
                          {!isMissed && (
                            <TouchableOpacity 
                              style={styles.skipBtn}
                              onPress={() => handleUpdateStatus(task.id, 'MISSED')}
                            >
                              <Text style={styles.skipBtnText}>Can't Go</Text>
                            </TouchableOpacity>
                          )}
                        </>
                      ) : (
                        <TouchableOpacity 
                          style={styles.undoBtn}
                          onPress={() => handleUpdateStatus(task.id, 'PENDING')}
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

          {/* Vitals Summary */}
          {Object.keys(vitals).length > 0 && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Daily Health Vitals</Text>
              <View style={styles.vitalsGrid}>
                {Object.entries(vitals).map(([k, v]) => (
                  <View key={k} style={styles.vitalBox}>
                    <Text style={styles.vitalLabel}>{k}</Text>
                    <Text style={styles.vitalValue}>{String(v)}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Today's Reminders Overview */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Configured Reminders</Text>
            {reminders.length === 0 ? (
              <Text style={styles.emptyText}>No reminders scheduled.</Text>
            ) : (
              reminders.map((r: any) => (
                <View key={r.id} style={styles.reminderRow}>
                  <Text style={styles.reminderBullet}>•</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reminderTitle}>{r.title}</Text>
                    <Text style={styles.reminderTime}>{r.recurrence}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background,
    paddingBottom: theme.spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xxl + 10,
    paddingBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    marginBottom: theme.spacing.lg,
  },
  backBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    marginRight: theme.spacing.sm,
  },
  backBtnText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.primary,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  statusCard: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    padding: theme.spacing.lg,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderLeftWidth: 5,
  },
  statusLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statusTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginVertical: 4,
  },
  statusHeadline: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  card: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    padding: theme.spacing.lg,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    marginTop: 2,
  },
  taskRow: {
    backgroundColor: theme.colors.background,
    borderRadius: 10,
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
  taskInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  taskIcon: {
    fontSize: 22,
    marginRight: 8,
  },
  taskTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  taskTitleDone: {
    textDecorationLine: 'line-through',
    color: '#059669',
  },
  taskStatusText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  taskBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  doneBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  doneBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
  },
  skipBtn: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  skipBtnText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  undoBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  undoBtnText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  vitalsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  vitalBox: {
    width: '47%',
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    borderRadius: theme.roundness,
    alignItems: 'center',
  },
  vitalLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  vitalValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.primary,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  reminderBullet: {
    fontSize: 20,
    color: theme.colors.primary,
    marginRight: theme.spacing.sm,
  },
  reminderTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  reminderTime: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  emptyText: {
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
});
