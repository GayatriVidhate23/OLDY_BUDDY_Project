import { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';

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

export default function CaregiverMessagesScreen() {
  const { elderId } = useLocalSearchParams<{ elderId: string }>();
  const { user } = useAuth();
  const router = useRouter();

  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [inputText, setInputText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const scrollViewRef = useRef<any>(null);

  useEffect(() => {
    if (!user || !elderId) return;
    loadMessages();
    const interval = setInterval(() => {
      loadMessages(false);
    }, 3000); // Poll every 3 seconds for active conversation
    return () => clearInterval(interval);
  }, [user, elderId]);

  const loadMessages = async (showLoading = true) => {
    if (!user || !elderId) return;
    if (showLoading) setLoading(true);
    try {
      const data = await fetchApi(`/v1/elders/${elderId}/messages?limit=50`);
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
    if (!text || !elderId) return;
    setSending(true);
    setErrorMsg('');
    try {
      await fetchApi(`/v1/elders/${elderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text, kind: 'text' }),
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
    'Remember your medicine 💊',
    'How are you feeling mom?',
    'On my way home now 🚗',
    'Love you! ❤️',
    'Dr. appointment tomorrow 🏥',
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
        <Text style={styles.headerTitle}>Elder Chat & Notes</Text>
      </View>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {/* Quick Suggestion Chips */}
      <View style={styles.quickSection}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickScroll}>
          {quickReplies.map((q, idx) => (
            <TouchableOpacity 
              key={idx} 
              style={styles.quickChip}
              onPress={() => handleSend(q)}
              disabled={sending}
            >
              <Text style={styles.quickChipText}>{q}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Message List */}
      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView 
          ref={scrollViewRef} 
          contentContainerStyle={styles.messagesList}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 ? (
            <Text style={styles.emptyText}>No messages yet. Send a check-in note to the elder.</Text>
          ) : (
            messages.map((m) => {
              const isCaregiver = m.sender_role?.toLowerCase() === 'caregiver' || m.sender_user_id === user?.id;
              const isUrgent = m.body.toLowerCase().includes('call me');
              const isRequest = m.kind === 'request' || m.body.startsWith('🛒') || m.body.startsWith('🩺') || m.body.startsWith('🍲') || m.body.startsWith('💊') || m.body.toLowerCase().includes('request:');
              return (
                <View 
                  key={m.id} 
                  style={[
                    styles.messageBubble, 
                    isCaregiver ? styles.bubbleCaregiver : styles.bubbleElder,
                    isUrgent ? styles.urgentBubble : {},
                    isRequest ? styles.requestBubble : {}
                  ]}
                >
                  <View style={styles.bubbleHeaderRow}>
                    <Text style={[styles.senderLabel, isCaregiver ? styles.textWhite : {}]}>
                      {isCaregiver ? 'You (Caregiver)' : 'Elder'}
                    </Text>
                    {isRequest && (
                      <View style={styles.requestBadge}>
                        <Text style={styles.requestBadgeText}>⭐ ELDER REQUEST</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.messageBody, isCaregiver ? styles.textWhite : {}]}>
                    {m.body}
                  </Text>
                  <Text style={[styles.timeLabel, isCaregiver ? styles.textLight : {}]}>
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
          placeholder="Write message to elder..."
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
  quickSection: {
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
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
    fontSize: 14,
    color: theme.colors.primary,
    fontWeight: '600',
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
  bubbleCaregiver: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 2,
  },
  bubbleElder: {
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
    backgroundColor: '#FFFBEB',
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
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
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
    fontSize: 16,
    color: theme.colors.text,
    lineHeight: 22,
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
    color: '#d1d5db',
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textSecondary,
    fontSize: 16,
    marginTop: 40,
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
});
