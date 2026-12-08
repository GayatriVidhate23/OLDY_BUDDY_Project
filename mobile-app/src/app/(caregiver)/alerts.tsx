import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Linking, Alert as RNAlert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { BigButton } from '../../components/BigButton';
import { useAuth } from '../../store/auth';


export default function CaregiverAlertsScreen() {
  const { elderId } = useLocalSearchParams<{ elderId: string }>();
  const { user } = useAuth();
  const router = useRouter();

  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  useEffect(() => {
    if (!user || !elderId) return;
    loadAlerts(true);
    const interval = setInterval(() => {
      loadAlerts(false);
    }, 3000);
    return () => clearInterval(interval);
  }, [user, elderId]);

  const loadAlerts = async (showLoading = true) => {
    if (!user || !elderId) return;
    if (!elderId) return;
    if (showLoading) setLoading(true);
    try {
      const data = await fetchApi(`/v1/elders/${elderId}/alerts?status=open`);
      setAlerts(data);
    } catch (e: any) {
      if (showLoading) setErrorMsg(e.message || 'Could not load alerts.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleAcknowledge = async (alertId: number) => {
    setActionLoading(alertId);
    setErrorMsg('');
    try {
      await fetchApi(`/v1/alerts/${alertId}/ack`, { method: 'POST' });
      await loadAlerts(false);
    } catch (e: any) {
      setErrorMsg(e.message || 'Acknowledge failed.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleResolve = async (alertId: number) => {
    setActionLoading(alertId);
    setErrorMsg('');
    try {
      await fetchApi(`/v1/alerts/${alertId}/resolve`, { method: 'POST' });
      await loadAlerts(false);
    } catch (e: any) {
      setErrorMsg(e.message || 'Resolution failed.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCallElder = (phone?: string) => {
    const targetPhone = phone || '+919876543210';
    Linking.openURL(`tel:${targetPhone}`).catch(() => {
      RNAlert.alert('Call Elder', `Direct calling unavailable. Elder phone number is: ${targetPhone}`);
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Active Emergency & Alerts</Text>

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.error} style={{ marginTop: 40 }} />
      ) : alerts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyEmoji}>✅</Text>
          <Text style={styles.emptyTitle}>All Clear!</Text>
          <Text style={styles.emptyText}>No active alerts or emergency requests at this moment.</Text>
        </View>
      ) : (
        alerts.map((alert) => {
          const isEmergency = alert.severity === 'EMERGENCY';
          return (
            <View key={alert.id} style={[styles.card, isEmergency ? styles.cardEmergency : {}]}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>{alert.title || 'Emergency Alert'}</Text>
                <View style={[styles.severityBadge, isEmergency ? styles.badgeEmergency : {}]}>
                  <Text style={styles.severityText}>{alert.severity}</Text>
                </View>
              </View>

              <Text style={styles.details}>{alert.details || 'Elder triggered an emergency protocol'}</Text>
              <Text style={styles.statusLine}>Status: <Text style={{ fontWeight: 'bold' }}>{alert.status.toUpperCase()}</Text></Text>
              
              <View style={styles.actionRow}>
                {actionLoading === alert.id ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : (
                  <>
                    <TouchableOpacity 
                      style={styles.callElderBtn}
                      onPress={() => handleCallElder(alert.elder_phone)}
                    >
                      <Text style={styles.callElderBtnText}>📞 Call Elder</Text>
                    </TouchableOpacity>

                    <TouchableOpacity 
                      style={styles.ackButton}
                      onPress={() => handleAcknowledge(alert.id)}
                    >
                      <Text style={styles.ackButtonText}>Acknowledge</Text>
                    </TouchableOpacity>

                    <TouchableOpacity 
                      style={styles.resolveButton}
                      onPress={() => handleResolve(alert.id)}
                    >
                      <Text style={styles.resolveButtonText}>Resolve</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          );
        })
      )}


      <BigButton 
        title="Back" 
        onPress={() => router.back()} 
        variant="secondary"
        style={{ marginTop: theme.spacing.xl }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.xl,
    paddingTop: theme.spacing.xxl * 2,
    paddingBottom: theme.spacing.xxl,
  },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
  },
  error: {
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
    padding: theme.spacing.sm,
    backgroundColor: '#ffe6e6',
    borderRadius: theme.roundness,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.xxl,
    borderRadius: theme.roundness,
    alignItems: 'center',
    marginVertical: 40,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: theme.spacing.md,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  emptyText: {
    fontSize: 15,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  card: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderRadius: theme.roundness,
    marginBottom: theme.spacing.lg,
    borderLeftWidth: 6,
    borderLeftColor: '#f59e0b',
    borderWidth: 1,
    borderColor: theme.colors.border,
    elevation: 2,
  },
  cardEmergency: {
    borderLeftColor: theme.colors.error,
    backgroundColor: '#fff7f7',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    flex: 1,
  },
  severityBadge: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeEmergency: {
    backgroundColor: '#fee2e2',
  },
  severityText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: theme.colors.error,
  },
  details: {
    fontSize: 14,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  statusLine: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  callElderBtn: {
    flex: 1.2,
    backgroundColor: '#dc2626',
    paddingVertical: 12,
    borderRadius: theme.roundness,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callElderBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  ackButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: theme.roundness,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ackButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  resolveButton: {
    flex: 0.9,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 12,
    borderRadius: theme.roundness,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resolveButtonText: {
    color: theme.colors.text,
    fontWeight: 'bold',
    fontSize: 14,
  },
});

