import { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';
import { ElderBottomNav } from '../../components/ElderBottomNav';

interface Message {
  id: number;
  elder_id: number;
  sender_user_id: number;
  sender_role: string;
  kind: string;
  body: string;
  created_at: string;
  read_at?: string;
}

export default function ElderMessagesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [inputText, setInputText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const scrollViewRef = useRef<any>(null);

  const elderId = user?.id;

  useEffect(() => {
    if (!elderId) return;
    loadMessages();
    const interval = setInterval(() => {
      loadMessages(false);
    }, 3000); // Polling every 3s for live chat
    return () => clearInterval(interval);
  }, [elderId]);

  const loadMessages = async (showLoading = true) => {
    if (!elderId) return;
    if (showLoading) setLoading(true);
    try {
      const data = await fetchApi(`/v1/elders/${elderId}/messages?limit=40`);
      // Sort oldest to newest for chat
      const sorted = [...data].reverse();
      setMessages(sorted);
    } catch (e: any) {
      if (showLoading) setErrorMsg(e.message || 'Could not load messages.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text) return;
    setSending(true);
    setErrorMsg('');
    const isRequest = text.startsWith('🛒') || text.startsWith('🩺') || text.startsWith('🍲') || text.startsWith('💊') || text.toLowerCase().includes('need') || text.toLowerCase().includes('doctor') || text.toLowerCase().includes('grocer');
    try {
      await fetchApi(`/v1/elders/${elderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text, kind: isRequest ? 'request' : 'text' }),
      });
      setInputText('');
      await loadMessages(false);
      scrollViewRef.current?.scrollToEnd({ animated: true });
    } catch (e: any) {
      setErrorMsg(e.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const quickReplies = [
    '🛒 Need Groceries & Essentials',
    '🩺 Need Doctor Appointment',
    '🍲 Need Fresh Meal',
    '💊 Need Medicine Refill',
    '📞 Please call me',
    '🚶‍♂️ Going for 4 PM walk',
    '✅ Completed my walk!',
    '😊 Feeling good today',
    '👋 Hello family',
  ];

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Family Messages</Text>
      </View>

      {/* Voice Buddy Companion Banner within Family Chat */}
      <TouchableOpacity 
        style={styles.buddyShortcutBanner}
        onPress={() => router.push('/(elder)/buddy' as any)}
      >
        <Text style={styles.buddyShortcutIcon}>🎙️</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.buddyShortcutTitle}>Talk to Oldy Buddy (AI Voice Companion)</Text>
          <Text style={styles.buddyShortcutSub}>Feeling lonely or want to talk? Tap here to speak.</Text>
        </View>
        <Text style={styles.buddyShortcutArrow}>›</Text>
      </TouchableOpacity>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {/* Quick 1-Tap Reply Chips */}
      <View style={styles.quickRepliesSection}>
        <Text style={styles.quickLabel}>Quick Send:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickScroll}>
          {quickReplies.map((q, idx) => (
            <TouchableOpacity 
              key={idx} 
              style={[styles.quickChip, q.includes('call me') ? styles.callMeChip : {}]}
              onPress={() => handleSend(q)}
              disabled={sending}
            >
              <Text style={[styles.quickChipText, q.includes('call me') ? styles.callMeText : {}]}>
                {q}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Chat Messages */}
      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView 
          ref={scrollViewRef} 
          contentContainerStyle={styles.messagesList}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 ? (
            <Text style={styles.emptyText}>No messages yet. Send a quick hello to your family!</Text>
          ) : (
            messages.map((m) => {
              const isMe = m.sender_role?.toLowerCase() === 'elder' || m.sender_user_id === user?.id;
              const isUrgent = m.body.toLowerCase().includes('call me');
              const isRequest = m.kind === 'request' || m.body.startsWith('🛒') || m.body.startsWith('🩺') || m.body.startsWith('🍲') || m.body.startsWith('💊');
              return (
                <View 
                  key={m.id} 
                  style={[
                    styles.messageBubble, 
                    isMe ? styles.bubbleMe : styles.bubbleThem,
                    isUrgent ? styles.urgentBubble : {},
                    isRequest ? styles.requestBubble : {}
                  ]}
                >
                  <View style={styles.bubbleHeaderRow}>
                    <Text style={[styles.senderLabel, isMe ? styles.textWhite : {}]}>
                      {isMe ? 'You (Elder)' : 'Caregiver / Family'}
                    </Text>
                    {isRequest && (
                      <View style={styles.requestBadge}>
                        <Text style={styles.requestBadgeText}>REQUEST</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.messageBody, isMe ? styles.textWhite : {}]}>
                    {m.body}
                  </Text>
                  <Text style={[styles.timeLabel, isMe ? styles.textLight : {}]}>
                    {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Input Row */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Type grocery or doctor request here..."
          value={inputText}
          onChangeText={setInputText}
          editable={!sending}
        />
        <TouchableOpacity 
          style={[styles.sendBtn, sending || !inputText.trim() ? styles.sendBtnDisabled : {}]}
          onPress={() => handleSend()}
          disabled={sending || !inputText.trim()}
        >
          {sending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.sendBtnText}>Send</Text>
          )}
        </TouchableOpacity>
      </View>

      <ElderBottomNav currentTab="chat" />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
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
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  quickRepliesSection: {
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  quickLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginLeft: theme.spacing.md,
    marginBottom: 4,
    fontWeight: '600',
  },
  quickScroll: {
    paddingHorizontal: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  quickChip: {
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: 20,
  },
  quickChipText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: theme.colors.primary,
  },
  callMeChip: {
    backgroundColor: '#fff0f0',
    borderColor: theme.colors.error,
  },
  callMeText: {
    color: theme.colors.error,
  },
  messagesList: {
    padding: theme.spacing.md,
    gap: theme.spacing.md,
  },
  messageBubble: {
    maxWidth: '82%',
    padding: theme.spacing.md,
    borderRadius: theme.roundness,
  },
  bubbleMe: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 2,
  },
  bubbleThem: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surface,
    borderBottomLeftRadius: 2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  urgentBubble: {
    borderColor: theme.colors.error,
    borderWidth: 2,
  },
  requestBubble: {
    borderColor: '#F59E0B',
    borderWidth: 2,
  },
  bubbleHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  requestBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  requestBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  senderLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
    marginBottom: 2,
  },
  messageBody: {
    fontSize: 18,
    color: theme.colors.text,
    lineHeight: 24,
  },
  timeLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  textWhite: {
    color: '#ffffff',
  },
  textLight: {
    color: '#e0e0e0',
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textSecondary,
    fontSize: 16,
    marginTop: 40,
    paddingHorizontal: theme.spacing.xl,
  },
  errorText: {
    color: theme.colors.error,
    textAlign: 'center',
    padding: theme.spacing.sm,
    backgroundColor: '#ffe6e6',
  },
  inputRow: {
    flexDirection: 'row',
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  input: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.roundness,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 12,
    fontSize: 16,
  },
  sendBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 12,
    borderRadius: theme.roundness,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: theme.colors.border,
  },
  sendBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  buddyShortcutBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#eff6ff',
    borderBottomWidth: 1,
    borderBottomColor: '#bfdbfe',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
  },
  buddyShortcutIcon: {
    fontSize: 26,
    marginRight: 10,
  },
  buddyShortcutTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1e40af',
  },
  buddyShortcutSub: {
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  buddyShortcutArrow: {
    fontSize: 22,
    color: '#3b82f6',
    fontWeight: 'bold',
    paddingLeft: 8,
  },
});
