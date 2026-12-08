import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';

interface TrendDay {
  date: string;
  reminders_completed: number;
  reminders_missed: number;
  checkins_completed: number;
  checkins_missed: number;
  conversations: number;
  daily_work_completed?: number;
  daily_work_missed?: number;
}

interface ActivityItem {
  id: number;
  activity_type: string;
  description: string;
  status: string;
  timestamp: string;
}

export default function CaregiverTrendsScreen() {
  const { elderId } = useLocalSearchParams<{ elderId: string }>();
  const { user } = useAuth();
  const router = useRouter();

  const [daysCount, setDaysCount] = useState<7 | 30>(7);
  const [trends, setTrends] = useState<TrendDay[]>([]);
  const [statusData, setStatusData] = useState<any>(null);
  const [todayActivities, setTodayActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [nudgingId, setNudgingId] = useState<number | null>(null);
  const [nudgeNotice, setNudgeNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !elderId) return;
    loadTrends();
    // Live synchronization poll every 3 seconds
    const interval = setInterval(() => {
      loadTrends(false);
    }, 3000);
    return () => clearInterval(interval);
  }, [user, elderId, daysCount]);

  const loadTrends = async (showLoading = true) => {
    if (!user || !elderId) return;
    if (showLoading) setLoading(true);
    setErrorMsg('');
    try {
      const [trendData, status, acts] = await Promise.all([
        fetchApi(`/v1/elders/${elderId}/trends?days=${daysCount}`),
        fetchApi(`/v1/elders/${elderId}/status`).catch(() => null),
        fetchApi(`/v1/elders/${elderId}/activities`).catch(() => []),
      ]);
      setTrends(trendData.days || []);
      setStatusData(status);
      setTodayActivities(acts || []);
    } catch (e: any) {
      if (showLoading) setErrorMsg(e.message || 'Could not load trends data.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleSendReminder = async (taskName: string, actId?: number) => {
    setNudgingId(actId || 99999);
    try {
      await fetchApi(`/v1/elders/${elderId}/nudge`, {
        method: 'POST',
        body: JSON.stringify({
          task_name: taskName,
          activity_id: actId,
          message: `Caregiver Reminder: Please go for your ${taskName} today! ❤️`,
        }),
      });
      setNudgeNotice(`Reminder sent to Elder for "${taskName}"!`);
      setTimeout(() => setNudgeNotice(null), 4000);
      await loadTrends(false);
    } catch (e: any) {
      console.log('Error sending reminder', e);
    } finally {
      setNudgingId(null);
    }
  };

  // Calculations
  const totalCompletedReminders = trends.reduce((acc, d) => acc + d.reminders_completed, 0);
  const totalMissedReminders = trends.reduce((acc, d) => acc + d.reminders_missed, 0);
  const totalReminders = totalCompletedReminders + totalMissedReminders;
  const reminderAdherence = totalReminders > 0 ? Math.round((totalCompletedReminders / totalReminders) * 100) : 100;

  const totalCompletedWork = trends.reduce((acc, d) => acc + (d.daily_work_completed || 0), 0);
  const totalMissedWork = trends.reduce((acc, d) => acc + (d.daily_work_missed || 0), 0);
  const totalWork = totalCompletedWork + totalMissedWork;
  const workAdherence = totalWork > 0 ? Math.round((totalCompletedWork / totalWork) * 100) : 85;

  const totalCompletedCheckins = trends.reduce((acc, d) => acc + d.checkins_completed, 0);
  const totalMissedCheckins = trends.reduce((acc, d) => acc + d.checkins_missed, 0);
  const totalCheckins = totalCompletedCheckins + totalMissedCheckins;
  const checkinAdherence = totalCheckins > 0 ? Math.round((totalCompletedCheckins / totalCheckins) * 100) : 100;

  const routineActivities = todayActivities.filter(a => 
    a.activity_type === 'WALK' || a.activity_type === 'ROUTINE' || a.activity_type === 'REMINDER'
  );

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Daily Work & Health Trends</Text>
      </View>

      {/* Days Toggle */}
      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, daysCount === 7 ? styles.activeTab : {}]}
          onPress={() => setDaysCount(7)}
        >
          <Text style={[styles.tabText, daysCount === 7 ? styles.activeTabText : {}]}>Last 7 Days</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, daysCount === 30 ? styles.activeTab : {}]}
          onPress={() => setDaysCount(30)}
        >
          <Text style={[styles.tabText, daysCount === 30 ? styles.activeTabText : {}]}>Last 30 Days</Text>
        </TouchableOpacity>
      </View>

      {nudgeNotice && (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeText}>✅ {nudgeNotice}</Text>
        </View>
      )}

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <>
          {/* Current Status Card */}
          {statusData && (
            <View style={styles.statusCard}>
              <View style={styles.statusHeaderRow}>
                <Text style={styles.statusLabel}>Overall Elder Status</Text>
                <View style={styles.liveSyncBadge}>
                  <Text style={styles.liveSyncDot}>●</Text>
                  <Text style={styles.liveSyncText}>Live Synced</Text>
                </View>
              </View>
              <Text style={styles.statusTitle}>{statusData.status}</Text>
              <Text style={styles.statusHeadline}>{statusData.headline}</Text>
            </View>
          )}

          {/* Adherence Overview KPI Cards */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { borderLeftColor: '#f59e0b' }]}>
              <Text style={styles.kpiValue}>{workAdherence}%</Text>
              <Text style={styles.kpiLabel}>Daily Work & Routine</Text>
              <Text style={styles.kpiSub}>
                {totalCompletedWork} walks/tasks done
              </Text>
            </View>

            <View style={[styles.kpiCard, { borderLeftColor: '#10b981' }]}>
              <Text style={styles.kpiValue}>{reminderAdherence}%</Text>
              <Text style={styles.kpiLabel}>Medication Adherence</Text>
              <Text style={styles.kpiSub}>
                {totalCompletedReminders} taken / {totalMissedReminders} missed
              </Text>
            </View>
          </View>

          {/* TODAY'S LIVE DAILY WORK & SCHEDULE STATUS */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>🚶‍♂️ Today's Daily Work & Routine Status</Text>
              <Text style={styles.sectionSubtitle}>
                If elder misses schedule, tap 'Send Reminder' to nudge their app
              </Text>
            </View>

            {routineActivities.length === 0 ? (
              <Text style={styles.emptyText}>No routine activities logged for today.</Text>
            ) : (
              routineActivities.map((act) => {
                const isCompleted = act.status === 'COMPLETED';
                const isMissed = act.status === 'MISSED' || act.status === 'NOT_GONE';
                const isWalk = act.activity_type === 'WALK' || act.description?.toLowerCase().includes('walk');

                return (
                  <View 
                    key={act.id} 
                    style={[
                      styles.activityRow,
                      isCompleted ? styles.rowDone : isMissed ? styles.rowMissed : {}
                    ]}
                  >
                    <View style={styles.actLeft}>
                      <Text style={styles.actIcon}>{isWalk ? '🚶‍♂️' : '💊'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.actDesc, isCompleted ? styles.actDescDone : {}]}>
                          {act.description}
                        </Text>
                        <Text style={[
                          styles.actStatusBadge,
                          isCompleted ? styles.badgeGreen : isMissed ? styles.badgeRed : styles.badgeYellow
                        ]}>
                          {isCompleted ? '✅ Elder Completed' : isMissed ? '❌ Missed / Elder did not go' : '⏳ Pending'}
                        </Text>
                      </View>
                    </View>

                    {/* Send Reminder Nudge Button */}
                    <TouchableOpacity 
                      style={styles.reminderBtn}
                      onPress={() => handleSendReminder(act.description, act.id)}
                      disabled={nudgingId === act.id}
                    >
                      {nudgingId === act.id ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.reminderBtnText}>🔔 Send Reminder</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </View>

          {/* Historical Daily Trend Breakdown */}
          <Text style={styles.historySectionHeader}>Daily History Breakdown ({daysCount} Days)</Text>
          {trends.length === 0 ? (
            <Text style={styles.emptyText}>No activity data available for this range.</Text>
          ) : (
            trends.map((day) => {
              const dateStr = new Date(day.date).toLocaleDateString([], { month: 'short', day: 'numeric', weekday: 'short' });
              return (
                <View key={day.date} style={styles.dayCard}>
                  <Text style={styles.dayDate}>{dateStr}</Text>
                  
                  <View style={styles.dayStatsRow}>
                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>Daily Work</Text>
                      <Text style={styles.statPillValue}>
                        🚶 {day.daily_work_completed || 0} done {day.daily_work_missed ? `(❌${day.daily_work_missed})` : ''}
                      </Text>
                    </View>

                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>Reminders</Text>
                      <Text style={styles.statPillValue}>
                        💊 {day.reminders_completed} {day.reminders_missed > 0 ? `(❌${day.reminders_missed})` : ''}
                      </Text>
                    </View>

                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>Check-ins</Text>
                      <Text style={styles.statPillValue}>
                        📞 {day.checkins_completed}
                      </Text>
                    </View>

                    <View style={styles.statPill}>
                      <Text style={styles.statPillLabel}>Chat</Text>
                      <Text style={styles.statPillValue}>
                        💬 {day.conversations}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background,
    paddingBottom: theme.spacing.xxl,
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
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.sm,
    margin: theme.spacing.lg,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
    borderRadius: theme.roundness,
  },
  activeTab: {
    backgroundColor: theme.colors.primary,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  activeTabText: {
    color: '#ffffff',
  },
  noticeBanner: {
    backgroundColor: '#ecfdf5',
    marginHorizontal: theme.spacing.lg,
    padding: theme.spacing.md,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: '#10b981',
    marginBottom: theme.spacing.md,
  },
  noticeText: {
    color: '#065f46',
    fontWeight: 'bold',
    textAlign: 'center',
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
    borderLeftColor: theme.colors.primary,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  liveSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveSyncDot: {
    color: '#10b981',
    fontSize: 10,
  },
  liveSyncText: {
    fontSize: 11,
    color: '#059669',
    fontWeight: 'bold',
  },
  statusTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginVertical: 4,
  },
  statusHeadline: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  kpiRow: {
    flexDirection: 'row',
    marginHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderLeftWidth: 4,
  },
  kpiValue: {
    fontSize: 26,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.text,
    marginTop: 2,
  },
  kpiSub: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.xl,
    padding: theme.spacing.lg,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sectionHeader: {
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  activityRow: {
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    borderRadius: 10,
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowDone: {
    borderColor: '#10b981',
    backgroundColor: '#f0fdf4',
  },
  rowMissed: {
    borderColor: theme.colors.error,
    backgroundColor: '#fff1f2',
  },
  actLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  actIcon: {
    fontSize: 22,
    marginRight: 8,
  },
  actDesc: {
    fontSize: 13,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  actDescDone: {
    textDecorationLine: 'line-through',
    color: '#059669',
  },
  actStatusBadge: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  badgeGreen: {
    color: '#059669',
  },
  badgeRed: {
    color: theme.colors.error,
  },
  badgeYellow: {
    color: '#d97706',
  },
  reminderBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  reminderBtnText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  historySectionHeader: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  dayCard: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dayDate: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  dayStatsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statPill: {
    flex: 1,
    backgroundColor: theme.colors.background,
    padding: 6,
    borderRadius: 6,
    alignItems: 'center',
  },
  statPillLabel: {
    fontSize: 10,
    color: theme.colors.textSecondary,
    marginBottom: 2,
  },
  statPillValue: {
    fontSize: 11,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  errorText: {
    color: theme.colors.error,
    textAlign: 'center',
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  emptyText: {
    color: theme.colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 12,
    fontStyle: 'italic',
  },
});
