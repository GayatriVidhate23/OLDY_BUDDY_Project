import { useState, useEffect, useRef } from 'react';
import { 
  View, Text, StyleSheet, ScrollView, ActivityIndicator, 
  TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, Alert as RNAlert, Linking, Modal
} from 'react-native';
import { useRouter } from 'expo-router';

import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';

interface Elder {
  id: number;
  full_name: string;
  phone?: string;
}

const quickReplySuggestions = [
  'How are you feeling right now? ❤️',
  'Did you drink some water? 💧',
  'Please remember your medicine 💊',
  'I will call you in a bit! 📞',
  'Love you, take care! 😊'
];

interface ActivityItem {
  id: number;
  activity_type: string;
  description: string;
  status: string;
  timestamp: string;
}

interface MessageItem {
  id: number;
  elder_id: number;
  sender_user_id: number;
  sender_role: string;
  kind: string;
  body: string;
  created_at: string;
}

interface ElderDashboardData {
  profile: any;
  status: any;
  reminders: any[];
  alerts: any[];
  activities: ActivityItem[];
  messages: MessageItem[];
  trends: any;
}

export default function CaregiverHomeScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  
  const [elders, setElders] = useState<Elder[]>([]);
  const [dashboardData, setDashboardData] = useState<Record<number, ElderDashboardData>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [ackLoading, setAckLoading] = useState<number | null>(null);
  
  // Dashboard quick messaging input state per elder
  const [quickMessageText, setQuickMessageText] = useState<Record<number, string>>({});
  const [sendingMsgElderId, setSendingMsgElderId] = useState<number | null>(null);

  // Nudge / Reminder loading per activity
  const [nudgingActId, setNudgingActId] = useState<number | null>(null);
  const [nudgeNotice, setNudgeNotice] = useState<string | null>(null);

  // Add Elder & Pair modal state
  const [addElderModalVisible, setAddElderModalVisible] = useState(false);
  const [newElderName, setNewElderName] = useState('Sunita Sharma');
  const [newElderPhone, setNewElderPhone] = useState('+919876543211');
  const [addingElder, setAddingElder] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadDashboard(true);
    // Poll every 3 seconds for immediate SOS detection and schedule synchronization
    const interval = setInterval(() => {
      loadDashboard(false);
    }, 3000);
    return () => clearInterval(interval);
  }, [user]);

  const loadDashboard = async (showLoading = true) => {
    if (!user) return;
    if (showLoading) setLoading(true);
    try {
      const eldersList = await fetchApi('/caregiver/elders');
      setElders(eldersList);

      const dataMap: Record<number, ElderDashboardData> = {};

      for (const elder of eldersList) {
        try {
          const [profile, status, reminders, alerts, activities, messages, trends] = await Promise.all([
            fetchApi(`/v1/elders/${elder.id}`).catch(() => null),
            fetchApi(`/v1/elders/${elder.id}/status`).catch(() => null),
            fetchApi(`/v1/elders/${elder.id}/reminders`).catch(() => []),
            fetchApi(`/v1/elders/${elder.id}/alerts?status=open`).catch(() => []),
            fetchApi(`/v1/elders/${elder.id}/activities`).catch(() => []),
            fetchApi(`/v1/elders/${elder.id}/messages?limit=10`).catch(() => []),
            fetchApi(`/v1/elders/${elder.id}/trends?days=7`).catch(() => null),
          ]);
          dataMap[elder.id] = { 
            profile, 
            status, 
            reminders: reminders || [], 
            alerts: alerts || [],
            activities: activities || [],
            messages: messages || [],
            trends: trends?.days || []
          };
        } catch (e) {
          dataMap[elder.id] = { 
            profile: null, 
            status: null, 
            reminders: [], 
            alerts: [], 
            activities: [], 
            messages: [],
            trends: [] 
          };
        }
      }

      setDashboardData(dataMap);
    } catch (e: any) {
      if (showLoading) setErrorMsg(e.message || 'Could not load dashboard.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleAckAlert = async (alertId: number) => {
    setAckLoading(alertId);
    try {
      await fetchApi(`/v1/alerts/${alertId}/ack`, { method: 'POST' });
      await loadDashboard(false);
    } catch (e) {
      console.log('Error acknowledging alert', e);
    } finally {
      setAckLoading(null);
    }
  };

  const handleSendReminderNudge = async (elderId: number, taskName: string, actId?: number) => {
    setNudgingActId(actId || 99999);
    try {
      await fetchApi(`/v1/elders/${elderId}/nudge`, {
        method: 'POST',
        body: JSON.stringify({
          task_name: taskName,
          activity_id: actId,
          message: `Reminder: Please remember your ${taskName}! ❤️`,
        }),
      });
      setNudgeNotice(`Reminder for "${taskName}" sent directly to Elder!`);
      setTimeout(() => setNudgeNotice(null), 4000);
      await loadDashboard(false);
    } catch (e: any) {
      console.log('Error sending nudge', e);
    } finally {
      setNudgingActId(null);
    }
  };

  const handleSendQuickMessage = async (elderId: number, textToSend?: string) => {
    const text = (textToSend || quickMessageText[elderId] || '').trim();
    if (!text) return;
    setSendingMsgElderId(elderId);
    try {
      await fetchApi(`/v1/elders/${elderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text, kind: 'text' }),
      });
      setQuickMessageText(prev => ({ ...prev, [elderId]: '' }));
      await loadDashboard(false);
    } catch (e: any) {
      console.log('Error sending message', e);
    } finally {
      setSendingMsgElderId(null);
    }
  };

  const formatLastActive = (dateString: string) => {
    if (!dateString) return 'Active just now';
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    
    if (diffHours === 0) {
      const diffMins = Math.floor(diffMs / (1000 * 60));
      return `${diffMins <= 0 ? '1' : diffMins}m ago`;
    }
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${Math.floor(diffHours / 24)}d ago`;
  };

  // Find any active SOS across all linked elders
  const activeEmergency = elders.find((elder) => {
    const data = dashboardData[elder.id];
    const isEmergStatus = data?.status?.status?.toLowerCase() === 'emergency' || data?.status?.status?.toLowerCase() === 'sos';
    const hasEmergencyAlert = data?.alerts?.some((a) => a.severity === 'EMERGENCY' || a.title?.toLowerCase().includes('emergency'));
    return isEmergStatus || hasEmergencyAlert;
  });

  const activeAlertObj = activeEmergency ? dashboardData[activeEmergency.id]?.alerts?.find((a) => a.severity === 'EMERGENCY') : null;

  const [buddyCheckinLoading, setBuddyCheckinLoading] = useState<number | null>(null);

  const handleCallElder = (phone?: string, elderName?: string) => {
    const targetPhone = phone || '+919876543210';
    Linking.openURL(`tel:${targetPhone}`).catch(() => {
      RNAlert.alert('Calling Elder', `Direct calling unavailable. Elder phone number is: ${targetPhone}`);
    });
  };

  const handleTriggerBuddyCheckin = async (elderId: number, elderName: string) => {
    setBuddyCheckinLoading(elderId);
    try {
      const res = await fetchApi(`/v1/elders/${elderId}/buddy-checkin`, { method: 'POST' });
      setNudgeNotice(`✅ AI Buddy checked in with ${elderName}: "${res.checkin_text?.substring(0, 45)}..."`);
      setTimeout(() => setNudgeNotice(''), 6000);
      await loadDashboard(false);
    } catch (e: any) {
      RNAlert.alert('Check-in error', e.message || 'Could not trigger buddy check-in');
    } finally {
      setBuddyCheckinLoading(null);
    }
  };

  const handleAddElderAndPair = async () => {
    const cleanName = newElderName.trim();
    const cleanPhone = newElderPhone.trim();
    if (!cleanName) {
      RNAlert.alert('Name Required', 'Please enter the elder name.');
      return;
    }
    setAddingElder(true);
    try {
      const created = await fetchApi('/v1/elders', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          phone_e164: cleanPhone || undefined,
          language_code: 'hi-IN',
          is_active: false,
        }),
      });
      setAddElderModalVisible(false);
      await loadDashboard(false);
      if (created?.user_id) {
        router.push(`/(caregiver)/pairing?elderId=${created.user_id}`);
      }
    } catch (e: any) {
      RNAlert.alert('Could not add elder', e.message || 'Please check details and try again.');
    } finally {
      setAddingElder(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>

      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Caregiver Dashboard</Text>
          <Text style={styles.welcomeSub}>Welcome back, {user?.full_name || 'Caregiver'}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => setAddElderModalVisible(true)} style={styles.addElderHeaderBtn}>
            <Text style={styles.addElderHeaderBtnText}>+ Pair Elder</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={signOut} style={styles.signOutButton}>
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      {/* Notice Banner for reminders */}
      {nudgeNotice && (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeBannerText}>✅ {nudgeNotice}</Text>
        </View>
      )}

      {/* TOP EMERGENCY SOS BANNER */}
      {activeEmergency && (
        <View style={styles.emergencyGlobalBanner}>
          <Text style={styles.emergencyBannerTitle}>🚨 SOS EMERGENCY ACTIVE!</Text>
          <Text style={styles.emergencyBannerBody}>
            {activeEmergency.full_name} pressed SOS! Immediate assistance required.
          </Text>
          <View style={styles.emergencyBannerActions}>
            <TouchableOpacity 
              style={styles.callNowBtn}
              onPress={() => handleCallElder(activeEmergency.phone, activeEmergency.full_name)}
            >
              <Text style={styles.callNowBtnText}>📞 Call {activeEmergency.full_name?.split(' ')[0] || 'Elder'} Now</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.viewAlertBtn}
              onPress={() => router.push(`/(caregiver)/alerts?elderId=${activeEmergency.id}`)}
            >
              <Text style={styles.viewAlertBtnText}>View Alert</Text>
            </TouchableOpacity>

            {activeAlertObj && (
              <TouchableOpacity 
                style={styles.ackBtn}
                onPress={() => handleAckAlert(activeAlertObj.id)}
                disabled={ackLoading === activeAlertObj.id}
              >
                {ackLoading === activeAlertObj.id ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.ackBtnText}>Acknowledge</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}


      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : elders.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No elder paired yet.</Text>
          <Text style={styles.emptySubText}>
            Add your elder and generate a 6-digit pairing code. They will enter the code on their phone to sync.
          </Text>
          <TouchableOpacity
            style={styles.emptyPairBtn}
            onPress={() => setAddElderModalVisible(true)}
          >
            <Text style={styles.emptyPairBtnText}>+ Add Elder & Get Pairing Code</Text>
          </TouchableOpacity>
        </View>
      ) : (
        elders.map((elder) => {
          const data = dashboardData[elder.id];
          const isSOS = data?.status?.status?.toLowerCase() === 'emergency' || 
                        data?.status?.status?.toLowerCase() === 'sos' ||
                        (data?.alerts && data.alerts.some(a => a.severity === 'EMERGENCY'));
          const openAlertsCount = data?.alerts?.length || 0;

          // Filter routine activities for today
          const dailyRoutines = (data?.activities || []).filter(a => 
            a.activity_type === 'WALK' || a.activity_type === 'ROUTINE' || a.activity_type === 'REMINDER'
          );

          // Calculate completed daily tasks
          const completedCount = dailyRoutines.filter(r => r.status === 'COMPLETED').length;
          const totalRoutineCount = dailyRoutines.length;

          // Recent messages (up to 3)
          const recentMsgs = [...(data?.messages || [])].reverse().slice(0, 3);

          return (
            <View key={elder.id} style={[styles.card, isSOS ? styles.cardSOS : {}]}>
              {/* Elder Card Header */}
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.cardTitle}>{elder.full_name}</Text>
                  <Text style={styles.elderSubtitle}>
                    Elder ID #{elder.id} • {data?.profile?.is_active === false ? 'Waiting for Pairing Code' : 'Synced & Monitored'}
                  </Text>
                </View>
                <TouchableOpacity 
                  style={styles.pairingButton}
                  onPress={() => router.push(`/(caregiver)/pairing?elderId=${elder.id}`)}
                >
                  <Text style={styles.pairingText}>Pairing Code</Text>
                </TouchableOpacity>
              </View>

              {data?.profile?.is_active === false && (
                <View style={styles.pendingPairingBanner}>
                  <Text style={styles.pendingPairingText}>
                    ⏳ Not synced yet — tap "Pairing Code" and enter the 6-digit code on the Elder device.
                  </Text>
                </View>
              )}

              {/* High-priority Emergency Call button if Elder is in SOS */}
              {isSOS && (
                <TouchableOpacity 
                  style={styles.cardSosCallBtn}
                  onPress={() => handleCallElder((elder as any).phone, elder.full_name)}
                >
                  <Text style={styles.cardSosCallBtnText}>🚨 📞 Call {elder.full_name?.split(' ')[0]} Immediately</Text>
                </TouchableOpacity>
              )}

              {/* Status and Last Active Stats */}
              <View style={styles.statsRow}>
                <View style={[styles.statBox, isSOS ? styles.statBoxSOS : {}]}>
                  <Text style={[styles.statLabel, isSOS ? styles.textWhite : {}]}>Health Status</Text>
                  <Text style={[styles.statValue, isSOS ? styles.textWhite : {}]}>
                    {isSOS ? '🚨 EMERGENCY' : (data?.status?.status || 'Normal')}
                  </Text>
                </View>
                
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>Open Alerts</Text>
                  <Text style={[styles.statValue, openAlertsCount > 0 ? { color: theme.colors.error } : {}]}>
                    {openAlertsCount > 0 ? `⚠️ ${openAlertsCount} Active` : '✅ None'}
                  </Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>Last Active</Text>
                  <Text style={styles.statValue}>
                    {data?.profile?.last_interaction_at 
                      ? formatLastActive(data.profile.last_interaction_at)
                      : 'Just now'}
                  </Text>
                </View>
              </View>

              {/* Action Grid */}
              <View style={styles.actionGrid}>
                <TouchableOpacity 
                  style={styles.gridBtn}
                  onPress={() => router.push(`/(caregiver)/messages?elderId=${elder.id}` as any)}
                >
                  <Text style={styles.gridBtnIcon}>💬</Text>
                  <Text style={styles.gridBtnText}>Chat & Notes</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={styles.gridBtn}
                  onPress={() => router.push(`/(caregiver)/trends?elderId=${elder.id}` as any)}
                >
                  <Text style={styles.gridBtnIcon}>📊</Text>
                  <Text style={styles.gridBtnText}>Daily Work & Trends</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={[styles.gridBtn, openAlertsCount > 0 ? styles.gridBtnAlert : {}]}
                  onPress={() => router.push(`/(caregiver)/alerts?elderId=${elder.id}`)}
                >
                  <Text style={styles.gridBtnIcon}>🔔</Text>
                  <Text style={[styles.gridBtnText, openAlertsCount > 0 ? styles.textError : {}]}>
                    Alerts {openAlertsCount > 0 ? `(${openAlertsCount})` : ''}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={styles.gridBtn}
                  onPress={() => router.push(`/(caregiver)/contacts?elderId=${elder.id}`)}
                >
                  <Text style={styles.gridBtnIcon}>📞</Text>
                  <Text style={styles.gridBtnText}>Contacts</Text>
                </TouchableOpacity>

                {/* Proactive AI Buddy Check-in Action */}
                <TouchableOpacity 
                  style={[styles.gridBtn, { backgroundColor: '#f0fdf4', borderColor: '#86efac' }]}
                  onPress={() => handleTriggerBuddyCheckin(elder.id, elder.full_name)}
                  disabled={buddyCheckinLoading === elder.id}
                >
                  <Text style={styles.gridBtnIcon}>{buddyCheckinLoading === elder.id ? '⏳' : '🤖'}</Text>
                  <Text style={[styles.gridBtnText, { color: '#166534', fontWeight: 'bold' }]}>
                    {buddyCheckinLoading === elder.id ? 'Checking...' : 'Buddy Check-in'}
                  </Text>
                </TouchableOpacity>
              </View>


              {/* 1. TODAY'S DAILY SCHEDULE & ROUTINE STATUS (WITH 4:00 PM WALK SYNC) */}
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <View>
                    <Text style={styles.sectionTitle}>📅 Today's Daily Schedule & Work</Text>
                    <Text style={styles.sectionSubtitle}>
                      Live sync with elder's app • {completedCount}/{totalRoutineCount} Tasks Done
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => router.push(`/(caregiver)/trends?elderId=${elder.id}` as any)}>
                    <Text style={styles.sectionLink}>Full Trend ›</Text>
                  </TouchableOpacity>
                </View>

                {dailyRoutines.length === 0 ? (
                  <Text style={styles.emptyNote}>No scheduled activities recorded for today.</Text>
                ) : (
                  dailyRoutines.map((routine) => {
                    const isDone = routine.status === 'COMPLETED';
                    const isMissed = routine.status === 'MISSED' || routine.status === 'NOT_GONE';
                    const isWalk = routine.activity_type === 'WALK' || routine.description?.toLowerCase().includes('walk');

                    return (
                      <View 
                        key={routine.id} 
                        style={[
                          styles.scheduleItem, 
                          isDone ? styles.scheduleItemDone : isMissed ? styles.scheduleItemMissed : {}
                        ]}
                      >
                        <View style={styles.scheduleItemLeft}>
                          <View style={[styles.routineIconWrap, isDone ? styles.iconWrapDone : isMissed ? styles.iconWrapMissed : {}]}>
                            <Text style={styles.routineIcon}>{isWalk ? '🚶‍♂️' : routine.activity_type === 'REMINDER' ? '💊' : '🌅'}</Text>
                          </View>
                          <View style={styles.routineContentCol}>
                            <Text style={[styles.routineTitle, isDone ? styles.routineTitleDone : {}]}>
                              {routine.description}
                            </Text>
                            <View style={styles.routineStatusBadgeRow}>
                              <Text style={[
                                styles.routineStatusPill,
                                isDone ? styles.pillDone : isMissed ? styles.pillMissed : styles.pillPending
                              ]}>
                                {isDone ? '✅ Completed' : isMissed ? '❌ Missed' : '⏳ Pending'}
                              </Text>
                              {isMissed && (
                                <Text style={styles.alertNudgeText}>Elder hasn't gone yet!</Text>
                              )}
                            </View>
                          </View>
                        </View>

                        {/* Caregiver Reminder Action Button */}
                        <TouchableOpacity 
                          style={styles.nudgeBtn}
                          onPress={() => handleSendReminderNudge(elder.id, routine.description, routine.id)}
                          disabled={nudgingActId === routine.id}
                          activeOpacity={0.8}
                        >
                          {nudgingActId === routine.id ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Text style={styles.nudgeBtnText}>🔔 Remind</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}
              </View>

              {/* 2. FAMILY MESSAGING & CHAT ON CAREGIVER DASHBOARD (REQUESTED) */}
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <View>
                    <Text style={styles.sectionTitle}>💬 Family Messages & Chat</Text>
                    <Text style={styles.sectionSubtitle}>Direct instant communication with {elder.full_name.split(' ')[0]}</Text>
                  </View>
                  <TouchableOpacity onPress={() => router.push(`/(caregiver)/messages?elderId=${elder.id}` as any)}>
                    <Text style={styles.sectionLink}>Open Chat ›</Text>
                  </TouchableOpacity>
                </View>

                {/* Recent Messages Preview */}
                <View style={styles.recentMsgBox}>
                  {recentMsgs.length === 0 ? (
                    <Text style={styles.emptyNote}>No messages exchanged yet today.</Text>
                  ) : (
                    recentMsgs.map((msg) => {
                      const isCaregiver = msg.sender_role === 'CAREGIVER';
                      return (
                        <View 
                          key={msg.id} 
                          style={[
                            styles.msgBubble, 
                            isCaregiver ? styles.msgBubbleRight : styles.msgBubbleLeft
                          ]}
                        >
                          <Text style={styles.msgSenderTag}>{isCaregiver ? 'You' : elder.full_name.split(' ')[0]}</Text>
                          <Text style={[styles.msgBodyText, isCaregiver ? styles.msgBodyTextWhite : {}]}>
                            {msg.body}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </View>

                {/* Quick Suggestion Chips */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickChipsScroll}>
                  {quickReplySuggestions.map((suggestion, idx) => (
                    <TouchableOpacity 
                      key={idx}
                      style={styles.quickChip}
                      onPress={() => handleSendQuickMessage(elder.id, suggestion)}
                    >
                      <Text style={styles.quickChipText}>{suggestion}</Text>
                    </TouchableOpacity>
                  ))}
                  {/* Add Elder & Pair Modal */}
      <Modal visible={addElderModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add & Pair Elder</Text>
            <Text style={styles.modalSub}>
              Enter your elder's details to generate a 6-digit pairing code for their device.
            </Text>
            <Text style={styles.modalLabel}>Elder Name</Text>
            <TextInput
              style={styles.modalInput}
              value={newElderName}
              onChangeText={setNewElderName}
              placeholder="e.g. Sunita Sharma"
            />
            <Text style={styles.modalLabel}>Phone Number</Text>
            <TextInput
              style={styles.modalInput}
              value={newElderPhone}
              onChangeText={setNewElderPhone}
              placeholder="+919876543211"
              keyboardType="phone-pad"
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => setAddElderModalVisible(false)}
                disabled={addingElder}
              >
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnConfirm]}
                onPress={handleAddElderAndPair}
                disabled={addingElder}
              >
                {addingElder ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalBtnConfirmText}>Generate Code</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>

                {/* Dashboard Inline Message Input */}
                <View style={styles.inputRow}>
                  <TextInput
                    style={styles.dashboardInput}
                    placeholder={`Message ${elder.full_name.split(' ')[0]}...`}
                    value={quickMessageText[elder.id] || ''}
                    onChangeText={(val) => setQuickMessageText(prev => ({ ...prev, [elder.id]: val }))}
                  />
                  <TouchableOpacity 
                    style={styles.sendBtn}
                    onPress={() => handleSendQuickMessage(elder.id)}
                    disabled={sendingMsgElderId === elder.id}
                  >
                    {sendingMsgElderId === elder.id ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.sendBtnText}>Send</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              {/* 3. ACTIVE REMINDERS PREVIEW */}
              <View style={styles.remindersSection}>
                <View style={styles.remindersHeader}>
                  <Text style={styles.sectionTitle}>⏰ Medication & Care Reminders</Text>
                  <TouchableOpacity onPress={() => router.push(`/(caregiver)/reminders?elderId=${elder.id}`)}>
                    <Text style={styles.manageLink}>Manage ›</Text>
                  </TouchableOpacity>
                </View>
                
                {data?.reminders?.length === 0 ? (
                  <Text style={styles.emptyReminders}>No medication reminders configured.</Text>
                ) : (
                  data?.reminders?.slice(0, 3).map((rem: any) => (
                    <View key={rem.id} style={styles.reminderItem}>
                      <Text style={styles.reminderTitle}>{rem.title}</Text>
                      <Text style={styles.reminderRecurrence}>{rem.recurrence}</Text>
                    </View>
                  ))
                )}
              </View>
            </View>
          );
        })
      )}
      {/* Add Elder & Pair Modal */}
      <Modal visible={addElderModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add & Pair Elder</Text>
            <Text style={styles.modalSub}>
              Enter your elder's details to generate a 6-digit pairing code for their device.
            </Text>
            <Text style={styles.modalLabel}>Elder Name</Text>
            <TextInput
              style={styles.modalInput}
              value={newElderName}
              onChangeText={setNewElderName}
              placeholder="e.g. Sunita Sharma"
            />
            <Text style={styles.modalLabel}>Phone Number</Text>
            <TextInput
              style={styles.modalInput}
              value={newElderPhone}
              onChangeText={setNewElderPhone}
              placeholder="+919876543211"
              keyboardType="phone-pad"
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => setAddElderModalVisible(false)}
                disabled={addingElder}
              >
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnConfirm]}
                onPress={handleAddElderAndPair}
                disabled={addingElder}
              >
                {addingElder ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalBtnConfirmText}>Generate Code</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 14,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
    paddingTop: theme.spacing.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  welcomeSub: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addElderHeaderBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.roundness,
  },
  addElderHeaderBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 12,
  },
  signOutButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  signOutText: {
    color: theme.colors.textSecondary,
    fontWeight: 'bold',
    fontSize: 13,
  },
  noticeBanner: {
    backgroundColor: '#ecfdf5',
    borderColor: '#10b981',
    borderWidth: 1,
    borderRadius: theme.roundness,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  noticeBannerText: {
    color: '#065f46',
    fontWeight: 'bold',
    textAlign: 'center',
    fontSize: 14,
  },
  emergencyGlobalBanner: {
    backgroundColor: '#990000',
    padding: theme.spacing.lg,
    borderRadius: theme.roundness,
    marginBottom: theme.spacing.lg,
    elevation: 4,
  },
  emergencyBannerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 4,
  },
  emergencyBannerBody: {
    fontSize: 16,
    color: '#ffffff',
    lineHeight: 22,
    marginBottom: theme.spacing.md,
  },
  emergencyBannerActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
  },
  callNowBtn: {
    flex: 1.2,
    backgroundColor: '#ffffff',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: theme.roundness,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  callNowBtnText: {
    color: '#b91c1c',
    fontWeight: 'bold',
    fontSize: 14,
  },
  viewAlertBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingVertical: 12,
    borderRadius: theme.roundness,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewAlertBtnText: {
    color: '#990000',
    fontWeight: 'bold',
    fontSize: 14,
  },

  ackBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.25)',
    paddingVertical: 12,
    borderRadius: theme.roundness,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ffffff',
  },
  ackBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    elevation: 2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardSOS: {
    borderColor: theme.colors.error,
    borderWidth: 2.5,
  },
  cardSosCallBtn: {
    backgroundColor: '#dc2626',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: theme.roundness,
    marginBottom: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 4,
  },
  cardSosCallBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15,
  },

  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  elderSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  pairingButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  pairingText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statBoxSOS: {
    backgroundColor: theme.colors.error,
  },
  statLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginBottom: 2,
    textAlign: 'center',
  },
  statValue: {
    fontSize: 13,
    fontWeight: 'bold',
    color: theme.colors.text,
    textAlign: 'center',
  },
  textWhite: {
    color: '#fff',
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  gridBtn: {
    flexBasis: '30%',
    flexGrow: 1,
    backgroundColor: theme.colors.background,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  gridBtnAlert: {
    borderColor: theme.colors.error,
    backgroundColor: '#fff0f0',
  },
  gridBtnIcon: {
    fontSize: 20,
    marginBottom: 3,
  },
  gridBtnText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: theme.colors.text,
    textAlign: 'center',
  },
  textError: {
    color: theme.colors.error,
  },
  sectionContainer: {
    backgroundColor: theme.colors.background,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  sectionSubtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 1,
  },
  sectionLink: {
    fontSize: 13,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  scheduleItem: {
    backgroundColor: theme.colors.surface,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  scheduleItemDone: {
    borderColor: '#a7f3d0',
    backgroundColor: '#f0fdf4',
  },
  scheduleItemMissed: {
    borderColor: '#fecdd3',
    backgroundColor: '#fff1f2',
  },
  scheduleItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
    minWidth: 0,
  },
  routineIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconWrapDone: {
    backgroundColor: '#d1fae5',
  },
  iconWrapMissed: {
    backgroundColor: '#fee2e2',
  },
  routineIcon: {
    fontSize: 18,
  },
  routineContentCol: {
    flex: 1,
    minWidth: 0,
  },
  routineTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
    lineHeight: 19,
  },
  routineTitleDone: {
    textDecorationLine: 'line-through',
    color: '#059669',
  },
  routineStatusBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  routineStatusPill: {
    fontSize: 11,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
    fontWeight: '600',
  },
  pillDone: {
    backgroundColor: '#d1fae5',
    color: '#065f46',
  },
  pillMissed: {
    backgroundColor: '#fee2e2',
    color: '#991b1b',
  },
  pillPending: {
    backgroundColor: '#fef3c7',
    color: '#92400e',
  },
  alertNudgeText: {
    fontSize: 11,
    color: theme.colors.error,
    fontWeight: 'bold',
  },
  nudgeBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  nudgeBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  recentMsgBox: {
    marginBottom: theme.spacing.sm,
    gap: 6,
  },
  msgBubble: {
    padding: 8,
    borderRadius: 10,
    maxWidth: '85%',
  },
  msgBubbleLeft: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  msgBubbleRight: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
  },
  msgSenderTag: {
    fontSize: 10,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
    marginBottom: 2,
  },
  msgBodyText: {
    fontSize: 13,
    color: theme.colors.text,
  },
  msgBodyTextWhite: {
    color: '#fff',
  },
  quickChipsScroll: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 6,
  },
  quickChip: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  quickChipText: {
    fontSize: 12,
    color: theme.colors.text,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  dashboardInput: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.roundness,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 8,
    fontSize: 13,
  },
  sendBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.lg,
    justifyContent: 'center',
    borderRadius: theme.roundness,
  },
  sendBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  remindersSection: {
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    borderRadius: theme.roundness,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  remindersHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  manageLink: {
    fontSize: 13,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  reminderItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  reminderTitle: {
    fontSize: 14,
    color: theme.colors.text,
  },
  reminderRecurrence: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  emptyReminders: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
  },
  emptyNote: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.roundness,
    padding: theme.spacing.xl,
    marginTop: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  emptySubText: {
    textAlign: 'center',
    color: theme.colors.textSecondary,
    fontSize: 14,
    marginBottom: 18,
    lineHeight: 20,
  },
  emptyPairBtn: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: theme.roundness,
  },
  emptyPairBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15,
  },
  pendingPairingBanner: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  pendingPairingText: {
    color: '#92400e',
    fontSize: 13,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 6,
  },
  modalSub: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 14,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  modalInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
    marginBottom: 12,
    backgroundColor: '#f8fafc',
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  modalBtnCancel: {
    backgroundColor: '#f1f5f9',
  },
  modalBtnCancelText: {
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  modalBtnConfirm: {
    backgroundColor: theme.colors.primary,
  },
  modalBtnConfirmText: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  error: {
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
  },
});
