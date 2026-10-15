import { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, TouchableOpacity, ActivityIndicator, Platform, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import { theme } from '../../theme';
import { useAuth } from '../../store/auth';
import { fetchApi } from '../../services/api';

type BuddyState = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING';

interface ChatMessage {
  id: string;
  sender: 'user' | 'buddy';
  text: string;
  time: string;
}

export default function TalkToBuddyScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const elderId = user?.id || 1;
  const elderName = user?.full_name?.split(' ')[0] || 'Sunita ji';

  const [buddyState, setBuddyState] = useState<BuddyState>('IDLE');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init-1',
      sender: 'buddy',
      text: `Hello ${elderName}! My name is Oldy Buddy (मेरा नाम ओल्डी बडी है). Main aapka pyara dost hoon. Aap mujhse dil khol kar baat kar sakte hain. Aaj aap kaisa mehsoos kar rahe hain?`,
      time: 'Just now',
    }
  ]);
  const [typedText, setTypedText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSpeakingAudio, setIsSpeakingAudio] = useState(false);
  const [language, setLanguage] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const [liveKitConnected, setLiveKitConnected] = useState(false);

  const scrollViewRef = useRef<ScrollView>(null);
  const sessionId = useRef(`buddy_${elderId}_${Date.now()}`).current;
  const recognitionRef = useRef<any>(null);

  // Initialize Web Speech Recognition if available in browser
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = language === 'hi-IN' ? 'hi-IN' : 'en-IN';

        recognition.onresult = (event: any) => {
          const transcript = event.results[0][0].transcript;
          handleUserSpeechReceived(transcript);
        };

        recognition.onerror = (event: any) => {
          console.log('Speech recognition error', event.error);
          setBuddyState('IDLE');
        };

        recognition.onend = () => {
          if (buddyState === 'LISTENING') {
            setBuddyState('IDLE');
          }
        };

        recognitionRef.current = recognition;
      }
    }
  }, [language]);

  const speakText = (text: string, onFinished?: () => void) => {
    setIsSpeakingAudio(true);
    setBuddyState('SPEAKING');
    try {
      Speech.stop();
      Speech.speak(text, {
        language: language === 'hi-IN' ? 'hi-IN' : 'en-US',
        rate: 0.88,
        pitch: 1.0,
        onDone: () => {
          setIsSpeakingAudio(false);
          setBuddyState('LISTENING');
          if (onFinished) onFinished();
        },
        onError: () => {
          setIsSpeakingAudio(false);
          setBuddyState('LISTENING');
        },
      });
    } catch (e) {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.9;
        utterance.lang = language === 'hi-IN' ? 'hi-IN' : 'en-IN';
        utterance.onstart = () => {
          setIsSpeakingAudio(true);
          setBuddyState('SPEAKING');
        };
        utterance.onend = () => {
          setIsSpeakingAudio(false);
          setBuddyState('LISTENING');
          if (onFinished) onFinished();
        };
        utterance.onerror = () => {
          setIsSpeakingAudio(false);
          setBuddyState('LISTENING');
        };
        window.speechSynthesis.speak(utterance);
      } else {
        setIsSpeakingAudio(false);
        setBuddyState('LISTENING');
      }
    }
  };

  const stopVoice = () => {
    try {
      Speech.stop();
    } catch (e) {}
    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAudio(false);
    setBuddyState('LISTENING');
  };

  // Auto-start Voice Agent on Mount: Directly connects with voice agent, speaks greeting, and continues dialogue loop
  useEffect(() => {
    const greetingMsg = language === 'hi-IN'
      ? `Hello ${elderName}! My name is Oldy Buddy. Main aapka pyara dost hoon. Aap mujhse dil khol kar baat kar sakte hain. Aaj aap kaisa mehsoos kar rahe hain?`
      : `Hello ${elderName}! My name is Oldy Buddy. I am your caring AI companion. How are you feeling today? You can talk to me freely.`;

    // Connect directly with backend voice agent session
    fetchApi('/v1/converse', {
      method: 'POST',
      body: JSON.stringify({
        session_id: sessionId,
        text: 'Hello, started voice session',
        elder_id: elderId,
        language: language,
      }),
    }).catch(() => {});

    // Verify LiveKit token connection
    fetchApi(`/v1/livekit/token?room_name=oldy-buddy-companion&elder_id=${elderId}&participant_name=${encodeURIComponent(elderName)}`)
      .then((data) => {
        if (data?.token) {
          setLiveKitConnected(true);
        }
      })
      .catch(() => {});

    // Automatically speak greeting after 300ms, then seamlessly transition to listening
    const timer = setTimeout(() => {
      speakText(greetingMsg, () => {
        if (recognitionRef.current) {
          try {
            recognitionRef.current.start();
          } catch (e) {}
        }
      });
    }, 300);

    return () => {
      clearTimeout(timer);
      stopVoice();
    };
  }, []);

  const handleMicTap = () => {
    setErrorMsg('');
    if (buddyState === 'SPEAKING') {
      stopVoice();
      return;
    }

    if (recognitionRef.current) {
      if (buddyState === 'IDLE') {
        setBuddyState('LISTENING');
        try {
          recognitionRef.current.lang = language;
          recognitionRef.current.start();
        } catch (e) {
          console.log('Recognition start error', e);
        }
      } else {
        setBuddyState('IDLE');
        try {
          recognitionRef.current.stop();
        } catch (e) {}
      }
    } else {
      setShowVoicePicker(true);
    }
  };

  const handleUserSpeechReceived = async (spokenText: string) => {
    if (!spokenText.trim()) {
      setBuddyState('LISTENING');
      return;
    }

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: spokenText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, userMsg]);
    setBuddyState('THINKING');

    await queryBuddyBackend(spokenText);
  };

  const handleTextSubmit = async () => {
    const text = typedText.trim();
    if (!text) return;

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, userMsg]);
    setTypedText('');
    setBuddyState('THINKING');

    await queryBuddyBackend(text);
  };

  const queryBuddyBackend = async (promptText: string) => {
    try {
      const resp = await fetchApi('/v1/converse', {
        method: 'POST',
        body: JSON.stringify({
          session_id: sessionId,
          text: promptText,
          elder_id: elderId,
          language: language,
        }),
      });

      const buddyReply = resp.reply_text || "Main hamesha aapke saath hoon!";
      
      const buddyMsg: ChatMessage = {
        id: `bud_${Date.now()}`,
        sender: 'buddy',
        text: buddyReply,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages(prev => [...prev, buddyMsg]);

      // Automatically speak the reply out loud and return to listening for continuous conversation!
      speakText(buddyReply, () => {
        if (recognitionRef.current) {
          try {
            recognitionRef.current.start();
          } catch (e) {}
        }
      });

      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 200);

    } catch (e: any) {
      setBuddyState('LISTENING');
      setErrorMsg(e.message || 'I could not connect right now. Please try again.');
    }
  };

  const quickPrompts = [
    'Hello Oldy Buddy! Kaise hain aap?',
    'I am feeling lonely today (अकेलापन लग रहा है)',
    'Tell me a short peaceful story (एक कहानी सुनाओ)',
    'Did I complete my 4 PM walk today?',
    'What should I do to feel cheerful?',
  ];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>Oldy Buddy Companion</Text>
          <Text style={styles.headerSub}>Always here to listen & talk ❤️</Text>
        </View>

        {/* Language Toggle */}
        <TouchableOpacity 
          style={styles.langBtn} 
          onPress={() => setLanguage(l => l === 'hi-IN' ? 'en-IN' : 'hi-IN')}
        >
          <Text style={styles.langBtnText}>{language === 'hi-IN' ? '🇮🇳 Hindi' : '🇬🇧 Eng'}</Text>
        </TouchableOpacity>
      </View>

      {/* Live Voice Agent Call Bar */}
      <View style={styles.liveCallBar}>
        <View style={[styles.liveCallDot, buddyState === 'SPEAKING' ? { backgroundColor: '#3b82f6' } : {}]} />
        <Text style={styles.liveCallText}>
          {buddyState === 'SPEAKING' 
            ? '🔊 Oldy Buddy bol rahe hain... (Speaking)' 
            : buddyState === 'LISTENING' 
            ? '🎙️ Listening... (Boliye Sunita ji, main sun raha hoon)' 
            : buddyState === 'THINKING' 
            ? '✨ Soch rahe hain... (Thinking)' 
            : '🟢 Connected with Voice Agent'}
        </Text>
      </View>

      {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}

      {/* Chat Messages Conversation Stream */}
      <ScrollView 
        ref={scrollViewRef} 
        contentContainerStyle={styles.chatScroll}
        showsVerticalScrollIndicator={false}
      >
        {messages.map((msg) => {
          const isBuddy = msg.sender === 'buddy';
          return (
            <View 
              key={msg.id} 
              style={[
                styles.messageBubble, 
                isBuddy ? styles.buddyBubble : styles.userBubble
              ]}
            >
              <View style={styles.bubbleHeader}>
                <Text style={styles.bubbleSender}>
                  {isBuddy ? '🤖 Oldy Buddy' : `${elderName} (You)`}
                </Text>
                {isBuddy && (
                  <TouchableOpacity 
                    style={styles.playAudioBtn}
                    onPress={() => speakText(msg.text)}
                  >
                    <Text style={styles.playAudioIcon}>🔊 Hear</Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text style={[styles.bubbleText, !isBuddy ? styles.userBubbleText : {}]}>
                {msg.text}
              </Text>
              <Text style={styles.bubbleTime}>{msg.time}</Text>
            </View>
          );
        })}

        {buddyState === 'THINKING' && (
          <View style={styles.thinkingBox}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.thinkingText}>Oldy Buddy is thinking...</Text>
          </View>
        )}
      </ScrollView>

      {/* Quick Prompts to spark conversation */}
      <View style={styles.quickPromptsContainer}>
        <Text style={styles.quickPromptHeader}>💡 Tap a thought to talk about:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickPromptsScroll}>
          {quickPrompts.map((p, idx) => (
            <TouchableOpacity 
              key={idx} 
              style={styles.promptChip}
              onPress={() => {
                setTypedText(p);
                handleUserSpeechReceived(p);
              }}
            >
              <Text style={styles.promptChipText}>{p}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Voice Mic & Controls Section */}
      <View style={styles.voiceControlPanel}>
        <TouchableOpacity 
          style={[
            styles.micLargeButton,
            buddyState === 'LISTENING' ? styles.micActive : {}
          ]}
          onPress={handleMicTap}
          activeOpacity={0.8}
        >
          <Text style={styles.micIcon}>
            {buddyState === 'LISTENING' ? '⏹️' : '🎙️'}
          </Text>
          <Text style={styles.micLabel}>
            {buddyState === 'LISTENING' ? 'Tap to Stop' : 'Tap to Speak'}
          </Text>
        </TouchableOpacity>

        {isSpeakingAudio && (
          <TouchableOpacity 
            style={styles.stopAudioBtn}
            onPress={stopVoice}
          >
            <Text style={styles.stopAudioText}>⏸️ Stop Voice</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Fallback Text Input Bar */}
      <View style={styles.inputBar}>
        <TextInput
          style={styles.textInput}
          placeholder="Or type what's on your mind..."
          value={typedText}
          onChangeText={setTypedText}
          onSubmitEditing={handleTextSubmit}
        />
        <TouchableOpacity 
          style={styles.sendButton}
          onPress={handleTextSubmit}
          disabled={!typedText.trim()}
        >
          <Text style={styles.sendButtonText}>Send</Text>
        </TouchableOpacity>
      </View>

      {/* Elder Voice Prompt Picker Modal */}
      <Modal
        visible={showVoicePicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowVoicePicker(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>🎙️ Boliye Sunita ji!</Text>
              <TouchableOpacity onPress={() => setShowVoicePicker(false)} style={styles.modalCloseBtn}>
                <Text style={styles.modalCloseText}>✕</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Tap any phrase below to talk to Oldy Buddy:</Text>
            
            <View style={styles.modalPhrasesList}>
              {[
                { hi: "Namaste! Aap kaise hain?", en: "Hello! How are you?" },
                { hi: "Aaj mujhe thoda akela lag raha hai.", en: "I am feeling a bit lonely today." },
                { hi: "Meri shaam ki 4 baje ki walk ho gayi kya?", en: "Did I finish my 4 PM evening walk?" },
                { hi: "Mujhe koi sundar puraani kahani sunao.", en: "Tell me a nice old story." },
                { hi: "Aapka din kaisa chal raha hai?", en: "How is your day going?" },
                { hi: "Mujhe acchi baatein karke khush kardo.", en: "Cheer me up with something nice." },
              ].map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.phraseCard}
                  onPress={() => {
                    setShowVoicePicker(false);
                    const phrase = language === 'hi-IN' ? item.hi : item.en;
                    handleUserSpeechReceived(phrase);
                  }}
                >
                  <Text style={styles.phraseEmoji}>🗣️</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.phraseText}>{language === 'hi-IN' ? item.hi : item.en}</Text>
                    <Text style={styles.phraseSubText}>{language === 'hi-IN' ? item.en : item.hi}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity 
              style={styles.modalCancelBtn}
              onPress={() => setShowVoicePicker(false)}
            >
              <Text style={styles.modalCancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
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
  headerTitleContainer: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  headerSub: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '600',
  },
  langBtn: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  langBtnText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1e40af',
  },
  liveCallBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eff6ff',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#dbeafe',
    gap: 8,
  },
  liveCallDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#22c55e',
  },
  liveCallText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1d4ed8',
  },
  errorBanner: {
    backgroundColor: '#fee2e2',
    color: '#991b1b',
    textAlign: 'center',
    padding: 8,
    fontSize: 13,
  },
  chatScroll: {
    padding: theme.spacing.lg,
    paddingBottom: 20,
  },
  messageBubble: {
    padding: theme.spacing.md,
    borderRadius: 16,
    marginBottom: theme.spacing.md,
    maxWidth: '88%',
    elevation: 1,
  },
  buddyBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    borderTopLeftRadius: 4,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
    borderTopRightRadius: 4,
  },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  bubbleSender: {
    fontSize: 11,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
  },
  playAudioBtn: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  playAudioIcon: {
    fontSize: 11,
    color: '#1d4ed8',
    fontWeight: 'bold',
  },
  bubbleText: {
    fontSize: 16,
    color: theme.colors.text,
    lineHeight: 23,
  },
  userBubbleText: {
    color: '#ffffff',
  },
  bubbleTime: {
    fontSize: 10,
    color: theme.colors.textSecondary,
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  thinkingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    alignSelf: 'flex-start',
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
  },
  thinkingText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
  },
  quickPromptsContainer: {
    backgroundColor: theme.colors.surface,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  quickPromptHeader: {
    fontSize: 11,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
    marginHorizontal: theme.spacing.lg,
    marginBottom: 6,
  },
  quickPromptsScroll: {
    paddingHorizontal: theme.spacing.lg,
    gap: 8,
  },
  promptChip: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  promptChipText: {
    fontSize: 12,
    color: theme.colors.text,
  },
  voiceControlPanel: {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  micLargeButton: {
    backgroundColor: theme.colors.primary,
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  micActive: {
    backgroundColor: theme.colors.error,
    transform: [{ scale: 1.08 }],
  },
  micIcon: {
    fontSize: 34,
  },
  micLabel: {
    fontSize: 10,
    color: '#ffffff',
    fontWeight: 'bold',
    marginTop: 2,
  },
  stopAudioBtn: {
    marginTop: 8,
    backgroundColor: '#fef2f2',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fca5a5',
  },
  stopAudioText: {
    fontSize: 11,
    color: '#b91c1c',
    fontWeight: 'bold',
  },
  inputBar: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 8,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderRadius: theme.roundness,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 8,
    fontSize: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sendButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: theme.roundness,
  },
  sendButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  modalCloseBtn: {
    padding: 6,
  },
  modalCloseText: {
    fontSize: 18,
    color: '#64748b',
    fontWeight: 'bold',
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 14,
  },
  modalPhrasesList: {
    gap: 10,
    marginBottom: 16,
  },
  phraseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#f1f5f9',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  phraseEmoji: {
    fontSize: 22,
    marginRight: 12,
  },
  phraseText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1e293b',
  },
  phraseSubText: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  modalCancelBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#64748b',
  },
});
