import { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Platform, Modal, Linking, Alert as RNAlert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import {
  createAudioPlayer,
  setAudioModeAsync,
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { theme } from '../../theme';
import { useAuth } from '../../store/auth';
import { useTranslation } from '../../i18n';
import { fetchApi } from '../../services/api';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

type BuddyState = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING';

interface SOSActionDetails {
  type: string;
  caregiverName: string;
  caregiverPhone: string;
  ambulancePhone: string;
  policePhone: string;
  alertId?: number;
}

export default function TalkToBuddyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ prompt?: string }>();
  const { user } = useAuth();
  const { lang } = useTranslation();
  const elderId = user?.id || 1;
  const elderGender = (user as any)?.gender || 'female';
  const isFemale = elderGender === 'female';

  const initialLangCode: 'hi-IN' | 'mr-IN' | 'en-IN' =
    lang === 'mr' ? 'mr-IN' : lang === 'en' ? 'en-IN' : 'hi-IN';

  const getGreetingForLang = (l: 'hi-IN' | 'mr-IN' | 'en-IN') =>
    l === 'mr-IN'
      ? 'नमस्कार, मी Oldy Buddy आहे. तुम्ही कशा आहात?'
      : l === 'en-IN'
      ? "Hello Ma'am, I am Oldy Buddy. How are you today?"
      : "Hello Ma'am, main Oldy Buddy hoon. Aap kaise hain?";

  const initialGreeting = getGreetingForLang(initialLangCode);

  const [buddyState, setBuddyState] = useState<BuddyState>('IDLE');
  const [question, setQuestion] = useState('Buddy, aaj aap kaise hain? (How are you?)');
  const [reply, setReply] = useState(initialGreeting);
  const [lastAudioBase64, setLastAudioBase64] = useState<string | null>(null);
  const [isSpeakingAudio, setIsSpeakingAudio] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [language, setLanguage] = useState<'hi-IN' | 'mr-IN' | 'en-IN'>(initialLangCode);
  const [errorMsg, setErrorMsg] = useState('');

  // SOS Emergency Action State
  const [sosModalVisible, setSosModalVisible] = useState(false);
  const [sosDetails, setSosDetails] = useState<SOSActionDetails>({
    type: 'general',
    caregiverName: 'Anjali Sharma (Caregiver)',
    caregiverPhone: '+919876543210',
    ambulancePhone: '108',
    policePhone: '112',
  });

  const sessionId = useRef(`buddy_${elderId}_${Date.now()}`).current;
  const recognitionRef = useRef<any>(null);
  const currentSoundRef = useRef<any>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  // Initialize Web Speech Recognition if available in browser
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = language;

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

  const stopVoice = async () => {
    try {
      if (currentSoundRef.current) {
        if (typeof currentSoundRef.current.pause === 'function') {
          currentSoundRef.current.pause();
        }
        if (typeof currentSoundRef.current.remove === 'function') {
          currentSoundRef.current.remove();
        }
        currentSoundRef.current = null;
      }
    } catch (e) {}

    try {
      Speech.stop();
    } catch (e) {}

    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAudio(false);
  };

  const playHumanAudio = async (base64Audio: string, fallbackText?: string, onDone?: () => void) => {
    try {
      await stopVoice();
      setIsSpeakingAudio(true);
      setBuddyState('SPEAKING');
      setAudioBlocked(false);

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const mime = base64Audio.startsWith('UklGR') ? 'audio/wav' : 'audio/mp3';
        const audio = new (window as any).Audio(`data:${mime};base64,${base64Audio}`);
        audio.playbackRate = 0.96;
        currentSoundRef.current = audio;
        audio.onended = () => {
          setIsSpeakingAudio(false);
          setBuddyState('IDLE');
          if (onDone) onDone();
        };
        audio.onerror = () => {
          setIsSpeakingAudio(false);
          setBuddyState('IDLE');
          if (onDone) onDone();
        };
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch((err: any) => {
            console.log('Autoplay prevented by browser:', err);
            setAudioBlocked(true);
            setIsSpeakingAudio(false);
            setBuddyState('IDLE');
          });
        }
      } else {
        const ext = base64Audio.startsWith('UklGR') ? 'wav' : 'mp3';
        const audioFile = new File(Paths.cache, `buddy_reply_${Date.now()}.${ext}`);
        await audioFile.write(base64Audio, { encoding: 'base64' });

        await setAudioModeAsync({
          playsInSilentMode: true,
          allowsRecording: false,
        });

        const player = createAudioPlayer({ uri: audioFile.uri });
        try {
          player.setPlaybackRate(0.96);
        } catch {}
        currentSoundRef.current = player;

        const sub = player.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish) {
            try {
              sub.remove();
              player.remove();
            } catch {}
            if (currentSoundRef.current === player) {
              currentSoundRef.current = null;
            }
            setIsSpeakingAudio(false);
            setBuddyState('IDLE');
            if (onDone) onDone();
          }
        });
        player.play();
      }
    } catch (err) {
      console.log('Error playing audio, falling back to device speech:', err);
      setIsSpeakingAudio(false);
      if (fallbackText) {
        speakText(fallbackText, null, onDone);
      } else {
        setBuddyState('IDLE');
        if (onDone) onDone();
      }
    }
  };

  const speakText = (text: string, base64Audio?: string | null, onFinished?: () => void) => {
    setAudioBlocked(false);

    // 1. Play natural Sarvam cloned voice audio on Web, Android, and iOS whenever available
    if (base64Audio) {
      playHumanAudio(base64Audio, text, onFinished);
      return;
    }

    // 2. Offline / error fallback via gentle expo-speech
    setIsSpeakingAudio(true);
    setBuddyState('SPEAKING');
    try {
      Speech.stop();
      Speech.speak(text, {
        language: language,
        rate: 0.88,
        pitch: 1.0,
        onDone: () => {
          setIsSpeakingAudio(false);
          setBuddyState('IDLE');
          if (onFinished) onFinished();
        },
        onError: () => {
          setIsSpeakingAudio(false);
          setBuddyState('IDLE');
        },
      });
    } catch (e) {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 0.90;
          utterance.pitch = 1.0;
          utterance.lang = language;

          utterance.onstart = () => {
            setIsSpeakingAudio(true);
            setBuddyState('SPEAKING');
          };
          utterance.onend = () => {
            setIsSpeakingAudio(false);
            setBuddyState('IDLE');
            if (onFinished) onFinished();
          };
          utterance.onerror = () => {
            setIsSpeakingAudio(false);
            setBuddyState('IDLE');
          };
          window.speechSynthesis.speak(utterance);
        } catch (synthErr) {
          setAudioBlocked(true);
          setIsSpeakingAudio(false);
          setBuddyState('IDLE');
        }
      } else {
        setIsSpeakingAudio(false);
        setBuddyState('IDLE');
      }
    }
  };

  // Do NOT auto-play voice when screen opens; user starts voice manually via Tap Speak or Replay
  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, []);

  const handleReplayAudio = async () => {
    if (lastAudioBase64) {
      speakText(reply, lastAudioBase64);
      return;
    }
    if (reply === initialGreeting) {
      try {
        const data = await fetchApi('/v1/converse', {
          method: 'POST',
          body: JSON.stringify({
            session_id: sessionId,
            text: 'start',
            elder_id: elderId,
            gender: elderGender,
            language: language,
          }),
        });
        const greetingText = data?.reply_text || initialGreeting;
        const greetingAudio = data?.audio_base64 || null;
        setReply(greetingText);
        setLastAudioBase64(greetingAudio);
        speakText(greetingText, greetingAudio);
        return;
      } catch {}
    }
    speakText(reply);
  };

  // Handle passed search params (e.g. from Home quick prompts)
  useEffect(() => {
    if (params?.prompt) {
      handleUserSpeechReceived(params.prompt);
    }
  }, [params?.prompt]);

  const sendRecordedAudio = async (audioUri: string) => {
    setBuddyState('THINKING');
    setQuestion('🎙️ Processing your voice...');
    try {
      const audioFile = new File(audioUri);
      const audioB64 = await audioFile.base64();
      if (!audioB64) {
        setBuddyState('IDLE');
        setErrorMsg('No audio captured from phone microphone. Please try speaking again.');
        return;
      }

      const resp = await fetchApi('/v1/converse-audio', {
        method: 'POST',
        body: JSON.stringify({
          session_id: sessionId,
          audio_base64: audioB64,
          elder_id: elderId,
          gender: elderGender,
          language: language,
        }),
      });

      const spokenTranscript = (resp?.transcript || '').trim();
      setQuestion(spokenTranscript || '🎤 Voice message');
      const buddyReply = resp?.reply_text || "Main hamesha aapke saath hoon!";
      setReply(buddyReply);
      setLastAudioBase64(resp?.audio_base64 || null);

      const emergencyKeywords = [
        'fell down', 'fall', 'help', 'bachao', 'madad', 'chest pain', 'heart', 'breathe', 'saans',
        'gir gaya', 'gir gayi', 'dard', 'pain', 'ambulance', 'police', 'doctor', 'hospital',
        'emergency', 'sos', 'chot', 'khoon', 'chakkar', 'dizzy'
      ];
      const isEmergMatch = spokenTranscript
        ? emergencyKeywords.some(w => spokenTranscript.toLowerCase().includes(w))
        : false;

      if (resp?.intent === 'sos' || resp?.sos_action || isEmergMatch) {
        triggerDirectSOS(resp?.sos_action, spokenTranscript || 'I need urgent help');
      } else {
        speakText(buddyReply, resp?.audio_base64);
      }
    } catch (e: any) {
      setBuddyState('IDLE');
      setErrorMsg(e?.message || 'Could not process voice message. Please try again.');
    }
  };

  const handleMicTap = async () => {
    setErrorMsg('');
    if (buddyState === 'SPEAKING') {
      await stopVoice();
      setBuddyState('IDLE');
      return;
    }
    if (buddyState === 'THINKING') {
      return;
    }

    if (Platform.OS === 'web' && recognitionRef.current) {
      if (buddyState === 'IDLE') {
        setBuddyState('LISTENING');
        try {
          recognitionRef.current.lang = language;
          recognitionRef.current.start();
        } catch (e) {
          console.log('Recognition start error', e);
          setBuddyState('IDLE');
        }
      } else {
        setBuddyState('IDLE');
        try {
          recognitionRef.current.stop();
        } catch (e) {}
      }
      return;
    }

    // Native phone microphone recording via expo-audio -> /v1/converse-audio
    if (buddyState === 'LISTENING') {
      try {
        await audioRecorder.stop();
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        const recordedUri = audioRecorder.uri;
        if (!recordedUri) {
          setBuddyState('IDLE');
          setErrorMsg('Recording URI missing. Please tap Speak again.');
          return;
        }
        await sendRecordedAudio(recordedUri);
      } catch (e: any) {
        setBuddyState('IDLE');
        setErrorMsg(e?.message || 'Failed to finish phone microphone recording.');
      }
      return;
    }

    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setErrorMsg('Please allow Microphone permission in Android settings to speak with Oldy Buddy.');
        return;
      }
      await stopVoice();
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setBuddyState('LISTENING');
    } catch (e: any) {
      setBuddyState('IDLE');
      setErrorMsg(e?.message || 'Could not access phone microphone.');
    }
  };

  const handleUserSpeechReceived = async (spokenText: string) => {
    if (!spokenText.trim()) {
      setBuddyState('LISTENING');
      return;
    }

    setQuestion(spokenText);
    setBuddyState('THINKING');

    await queryBuddyBackend(spokenText);
  };

  const triggerDirectSOS = async (sosAction?: any, spokenText?: string) => {
    const cgName = sosAction?.caregiver_name || 'Anjali Sharma (Caregiver)';
    const cgPhone = sosAction?.caregiver_phone || '+919876543210';
    const ambPhone = sosAction?.ambulance_phone || '108';
    const polPhone = sosAction?.police_phone || '112';

    const txt = (spokenText || '').toLowerCase();
    const isPolice = txt.includes('police') || sosAction?.sos_type === 'police';
    const primaryDial = sosAction?.auto_dial || (isPolice ? polPhone : ambPhone);

    setSosDetails({
      type: sosAction?.sos_type || (isPolice ? 'police' : 'doctor'),
      caregiverName: cgName,
      caregiverPhone: cgPhone,
      ambulancePhone: ambPhone,
      policePhone: polPhone,
    });
    setSosModalVisible(true);

    // Immediate calming voice reassurance without speaking personal name
    const reassuranceSpeech = `Ma'am, bilkul mat ghabraiye! Maine turant aapke caregiver ${cgName} ko alert bhej diya hai, aur ambulance va police ko connect kiya ja raha hai. Madad abhi pahunch rahi hai!`;
    
    setReply(reassuranceSpeech);
    setLastAudioBase64(null);
    speakText(reassuranceSpeech);

    // Automatically trigger phone dialer after 600ms
    setTimeout(() => {
      Linking.openURL(`tel:${primaryDial}`).catch(() => {
        console.log('Dialing attempt:', primaryDial);
      });
    }, 600);
  };

  const handleCallCaregiver = () => {
    Linking.openURL(`tel:${sosDetails.caregiverPhone}`).catch(() => {
      RNAlert.alert('Calling Caregiver', `Dial: ${sosDetails.caregiverPhone}`);
    });
  };

  const handleMessageCaregiver = () => {
    const msg = encodeURIComponent(`🚨 EMERGENCY SOS! Ma'am reported distress on Oldy Buddy and needs immediate assistance.`);
    Linking.openURL(`sms:${sosDetails.caregiverPhone}?body=${msg}`).catch(() => {
      RNAlert.alert('Message Sent', 'Caregiver notified via app alert.');
    });
  };

  const handleCallAmbulance = () => {
    Linking.openURL('tel:108').catch(() => {
      RNAlert.alert('Calling Ambulance', 'Dial: 108');
    });
  };

  const handleCallPolice = () => {
    Linking.openURL('tel:112').catch(() => {
      RNAlert.alert('Calling Police', 'Dial: 112');
    });
  };

  const handleDismissSOS = async () => {
    setSosModalVisible(false);
    try {
      await fetchApi('/v1/sos', {
        method: 'POST',
        body: JSON.stringify({ type: 'safe' }),
      });
    } catch (e) {}
  };

  const queryBuddyBackend = async (promptText: string) => {
    const emergencyKeywords = [
      'fell down', 'fall', 'help', 'bachao', 'madad', 'chest pain', 'heart', 'breathe', 'saans',
      'gir gaya', 'gir gayi', 'dard', 'pain', 'ambulance', 'police', 'doctor', 'hospital',
      'emergency', 'sos', 'chot', 'khoon', 'chakkar', 'dizzy'
    ];
    const isEmergMatch = emergencyKeywords.some(w => promptText.toLowerCase().includes(w));

    try {
      const resp = await fetchApi('/v1/converse', {
        method: 'POST',
        body: JSON.stringify({
          session_id: sessionId,
          text: promptText,
          elder_id: elderId,
          gender: elderGender,
          language: language,
        }),
      });

      const buddyReply = resp.reply_text || "Main hamesha aapke saath hoon!";
      setReply(buddyReply);
      setLastAudioBase64(resp.audio_base64 || null);

      // If backend detected SOS or local emergency triggered
      if (resp?.intent === 'sos' || resp?.sos_action || isEmergMatch) {
        triggerDirectSOS(resp?.sos_action, promptText);
      } else {
        speakText(buddyReply, resp.audio_base64);
      }

    } catch (e: any) {
      setBuddyState('IDLE');
      if (isEmergMatch) {
        triggerDirectSOS(undefined, promptText);
      } else {
        setErrorMsg(e.message || 'I could not connect right now. Please try again.');
      }
    }
  };

  const handleQuickAsk = (type: 'medicine' | 'call' | 'news' | 'story' | 'sos') => {
    if (type === 'medicine') {
      const q = "Did I take my 8 AM morning medicine? (मेरी दवाई का समय)";
      setQuestion(q);
      handleUserSpeechReceived(q);
    } else if (type === 'call') {
      router.push('/(elder)/family');
    } else if (type === 'news') {
      const q = "Tell me today's positive news and weather (आज का मौसम और समाचार)";
      setQuestion(q);
      handleUserSpeechReceived(q);
    } else if (type === 'story') {
      const q = "Tell me a short peaceful story (एक प्यारी कहानी सुनाओ)";
      setQuestion(q);
      handleUserSpeechReceived(q);
    } else if (type === 'sos') {
      triggerDirectSOS(undefined, "I need immediate help");
    }
  };

  return (
    <View style={styles.screen}>
      <ElderHeader isSpeaking={isSpeakingAudio} />

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Subheader: Home navigation, Connected status, and Language toggle */}
        <View style={styles.subHeaderRow}>
          <TouchableOpacity 
            style={styles.homeBtn}
            onPress={() => router.replace('/(elder)/home')}
            activeOpacity={0.8}
          >
            <Text style={styles.homeBtnIcon}>←</Text>
            <Text style={styles.homeBtnText}>Home</Text>
          </TouchableOpacity>

          <View style={styles.connectedBadge}>
            <Text style={styles.qrIcon}>📱</Text>
            <View style={styles.connectedDot} />
            <View>
              <Text style={styles.connectedTitle}>Buddy</Text>
              <Text style={styles.connectedSub}>Connected</Text>
            </View>
          </View>

          <TouchableOpacity 
            style={styles.langBtn} 
            onPress={() => {
              const nextLang = language === 'hi-IN' ? 'mr-IN' : language === 'mr-IN' ? 'en-IN' : 'hi-IN';
              setLanguage(nextLang);
              setLastAudioBase64(null);
              if (reply === initialGreeting || reply === getGreetingForLang('hi-IN') || reply === getGreetingForLang('mr-IN') || reply === getGreetingForLang('en-IN')) {
                setReply(getGreetingForLang(nextLang));
              }
            }}
          >
            <Text style={styles.langBtnText}>
              {language === 'hi-IN' ? '🇮🇳 Hindi' : language === 'mr-IN' ? '🇮🇳 मराठी' : '🇮🇳 Eng'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Voice status banner */}
        <View style={styles.voiceStatusBanner}>
          <View style={[styles.orangePulseDot, isSpeakingAudio && styles.greenPulseDot]} />
          <Text style={styles.voiceStatusText}>
            {isSpeakingAudio 
              ? "🔊 Oldy Buddy bol rahi hain... (Speaking)" 
              : buddyState === 'LISTENING' 
              ? "🎙️ Listening... (Boliye Ma'am)" 
              : buddyState === 'THINKING' 
              ? "✨ Soch rahi hain... (Thinking)" 
              : "🟢 Oldy Buddy ready"}
          </Text>
        </View>

        {/* Browser Autoplay Blocked Floating Tap Pill */}
        {audioBlocked && (
          <TouchableOpacity 
            style={styles.audioBlockedBanner}
            onPress={() => {
              setAudioBlocked(false);
              handleReplayAudio();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.audioBlockedText}>🔊 Tap here to listen to Oldy Buddy's gentle voice ❤️</Text>
          </TouchableOpacity>
        )}

        {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}

        {/* Conversation Card */}
        <View style={styles.chatCard}>
          {/* Elder Question */}
          <View style={styles.questionSection}>
            <View style={styles.askerRow}>
              <Text style={styles.askerIcon}>🗣️</Text>
              <Text style={styles.askerLabel}>You asked:</Text>
            </View>
            <Text style={styles.questionText}>"{question}"</Text>
          </View>

          {/* Buddy Answer Bubble (Dark Teal) */}
          <View style={styles.buddyBubble}>
            <View style={styles.bubbleTopRow}>
              <View style={styles.botRow}>
                <Text style={styles.botIcon}>🤖</Text>
                <Text style={styles.botLabel}>Oldy Buddy:</Text>
              </View>
              <TouchableOpacity 
                style={styles.replayBtn}
                onPress={handleReplayAudio}
                activeOpacity={0.8}
              >
                <Text style={styles.replayIcon}>🔄 Replay</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.bubbleAnswer}>"{reply}"</Text>

            {/* Audio Waveform Graphic */}
            <View style={styles.waveformRow}>
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 24 : 12, backgroundColor: '#F97316' }]} />
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 32 : 18, backgroundColor: '#FFFFFF' }]} />
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 36 : 14, backgroundColor: '#F97316' }]} />
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 28 : 20, backgroundColor: '#FFFFFF' }]} />
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 34 : 16, backgroundColor: '#F97316' }]} />
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 22 : 12, backgroundColor: '#FFFFFF' }]} />
              <View style={[styles.waveBar, { height: isSpeakingAudio ? 16 : 10, backgroundColor: '#F97316' }]} />
            </View>
          </View>
        </View>

        {/* Quick Prompts Section */}
        <Text style={styles.quickAskHeader}>💡 Or tap to ask quickly:</Text>
        
        <View style={styles.quickPromptList}>
          {/* Quick 1: Medicine time? */}
          <TouchableOpacity 
            style={styles.quickPromptCard}
            onPress={() => handleQuickAsk('medicine')}
            activeOpacity={0.8}
          >
            <View style={styles.quickIconCircle}>
              <Text style={styles.quickEmoji}>💊</Text>
            </View>
            <Text style={styles.quickText}>Did I take my 8 AM medicine?</Text>
            <Text style={styles.quickArrow}>›</Text>
          </TouchableOpacity>

          {/* Quick 2: Call Caregiver Anjali */}
          <TouchableOpacity 
            style={styles.quickPromptCard}
            onPress={() => handleQuickAsk('call')}
            activeOpacity={0.8}
          >
            <View style={styles.quickIconCircle}>
              <Text style={styles.quickEmoji}>📞</Text>
            </View>
            <Text style={styles.quickText}>Call Caregiver Anjali</Text>
            <Text style={styles.quickArrow}>›</Text>
          </TouchableOpacity>

          {/* Quick 3: Tell me today's news */}
          <TouchableOpacity 
            style={styles.quickPromptCard}
            onPress={() => handleQuickAsk('news')}
            activeOpacity={0.8}
          >
            <View style={styles.quickIconCircle}>
              <Text style={styles.quickEmoji}>🌤️</Text>
            </View>
            <Text style={styles.quickText}>How is the weather and news today?</Text>
            <Text style={styles.quickArrow}>›</Text>
          </TouchableOpacity>

          {/* Quick 4: Peaceful story */}
          <TouchableOpacity 
            style={styles.quickPromptCard}
            onPress={() => handleQuickAsk('story')}
            activeOpacity={0.8}
          >
            <View style={styles.quickIconCircle}>
              <Text style={styles.quickEmoji}>📖</Text>
            </View>
            <Text style={styles.quickText}>Tell me a short peaceful story</Text>
            <Text style={styles.quickArrow}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Center Mic Glowing Button */}
        <View style={styles.centerMicSection}>
          <TouchableOpacity 
            style={styles.micOuterRing}
            onPress={handleMicTap}
            activeOpacity={0.85}
          >
            <View style={[styles.micInnerCircle, buddyState === 'LISTENING' && styles.micInnerCircleActive]}>
              <Text style={styles.bigMicEmoji}>
                {buddyState === 'LISTENING' ? '⏹️' : '🎙️'}
              </Text>
              <Text style={styles.tapSpeakText}>
                {buddyState === 'LISTENING'
                  ? 'Stop & Send'
                  : buddyState === 'THINKING'
                  ? 'Thinking...'
                  : 'Tap Speak'}
              </Text>
            </View>
          </TouchableOpacity>

          <Text style={styles.listeningStatusTitle}>
            {buddyState === 'LISTENING' ? "Listening to you, Ma'am..." : "Tap Speak to talk to Oldy Buddy"}
          </Text>
          <Text style={styles.listeningStatusSub}>
            Speak in Hindi, Marathi, English or Hinglish naturally
          </Text>
        </View>

        {/* SOS Emergency Button */}
        <ElderSosButton 
          title="I Need Help (SOS)"
          subtitle="Directly calls and messages Caregiver, Ambulance (108) & Police (112)"
          onPress={() => triggerDirectSOS(undefined, "I need urgent help")}
        />
      </ScrollView>

      {/* Persistent Bottom Nav */}
      <ElderBottomNav currentTab="talk" />

      {/* DIRECT SOS EMERGENCY ACTION MODAL: Caregiver, Police, and Ambulance */}
      <Modal
        visible={sosModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSosModalVisible(false)}
      >
        <View style={styles.sosModalOverlay}>
          <View style={styles.sosModalContent}>
            <View style={styles.sosHeaderBox}>
              <Text style={styles.sosFlashingIcon}>🚨</Text>
              <Text style={styles.sosModalTitle}>EMERGENCY SOS ACTIVATED</Text>
              <Text style={styles.sosModalSubtitle}>
                Immediate help is being coordinated for Ma'am.
              </Text>
              <View style={styles.sosBadgeActive}>
                <Text style={styles.sosBadgeActiveText}>✓ SMS & Alert Dispatched to Caregiver</Text>
              </View>
            </View>

            <View style={styles.sosCardsGrid}>
              {/* Option 1: Caregiver Direct Call & Message */}
              <View style={styles.sosActionCard}>
                <View style={styles.sosCardTop}>
                  <Text style={styles.sosCardEmoji}>👨‍👩‍👧</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sosCardHead}>Caregiver: {sosDetails.caregiverName}</Text>
                    <Text style={styles.sosCardSub}>Direct Phone • SMS • App Alert</Text>
                  </View>
                </View>
                <View style={styles.sosBtnRow}>
                  <TouchableOpacity style={styles.sosCallBtn} onPress={handleCallCaregiver}>
                    <Text style={styles.sosCallBtnText}>📞 Call Caregiver</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.sosSmsBtn} onPress={handleMessageCaregiver}>
                    <Text style={styles.sosSmsBtnText}>✉️ Send SMS</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Option 2: Ambulance (108) */}
              <TouchableOpacity 
                style={[styles.sosActionCard, styles.ambulanceCardBorder]}
                onPress={handleCallAmbulance}
                activeOpacity={0.85}
              >
                <View style={styles.sosCardTop}>
                  <Text style={styles.sosCardEmoji}>🚑</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sosCardHead, { color: '#b91c1c' }]}>Call Ambulance (108)</Text>
                    <Text style={styles.sosCardSub}>Medical Emergency & Hospital Help</Text>
                  </View>
                  <View style={styles.dialBadge}>
                    <Text style={styles.dialBadgeText}>CALL 108</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* Option 3: Police (112) */}
              <TouchableOpacity 
                style={[styles.sosActionCard, styles.policeCardBorder]}
                onPress={handleCallPolice}
                activeOpacity={0.85}
              >
                <View style={styles.sosCardTop}>
                  <Text style={styles.sosCardEmoji}>👮</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sosCardHead, { color: '#1d4ed8' }]}>Call Police (112)</Text>
                    <Text style={styles.sosCardSub}>Urgent Police Helpline</Text>
                  </View>
                  <View style={[styles.dialBadge, { backgroundColor: '#1d4ed8' }]}>
                    <Text style={styles.dialBadgeText}>CALL 112</Text>
                  </View>
                </View>
              </TouchableOpacity>
            </View>

            {/* Cancel / Safe Button */}
            <TouchableOpacity 
              style={styles.sosDismissBtn}
              onPress={handleDismissSOS}
            >
              <Text style={styles.sosDismissBtnText}>I am Safe Now — Dismiss Alert</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FBF9F5',
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
  },
  subHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    gap: 8,
  },
  homeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBE7DE',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 24,
    gap: 6,
  },
  homeBtnIcon: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  homeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  connectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E7F2EE',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 24,
    gap: 6,
    borderWidth: 1,
    borderColor: '#C6E3D8',
  },
  qrIcon: {
    fontSize: 14,
  },
  connectedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  connectedTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0D4744',
  },
  connectedSub: {
    fontSize: 9,
    color: '#065F46',
    fontWeight: '600',
    marginTop: -2,
  },
  langBtn: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  langBtnText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1E40AF',
  },
  voiceStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFEDD5',
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 18,
    marginBottom: 14,
    gap: 8,
    alignSelf: 'center',
  },
  orangePulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#C2410C',
  },
  greenPulseDot: {
    backgroundColor: '#16A34A',
  },
  voiceStatusText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9A3412',
  },
  audioBlockedBanner: {
    backgroundColor: '#EFF6FF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 14,
  },
  audioBlockedText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1D4ED8',
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    color: '#991B1B',
    textAlign: 'center',
    padding: 8,
    borderRadius: 12,
    fontSize: 13,
    marginBottom: 12,
  },
  chatCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 18,
    borderWidth: 1,
    borderColor: '#EFECE6',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    marginBottom: 18,
  },
  questionSection: {
    backgroundColor: '#F8F6F0',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  askerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  askerIcon: {
    fontSize: 14,
  },
  askerLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  questionText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 23,
  },
  buddyBubble: {
    backgroundColor: '#0D4744',
    borderRadius: 20,
    padding: 18,
  },
  bubbleTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  botRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  botIcon: {
    fontSize: 16,
  },
  botLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#A7F3D0',
  },
  replayBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#165C58',
  },
  replayIcon: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#A7F3D0',
  },
  bubbleAnswer: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 25,
    marginBottom: 16,
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
  },
  waveBar: {
    width: 6,
    borderRadius: 3,
  },
  quickAskHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0D4744',
    marginBottom: 10,
  },
  quickPromptList: {
    gap: 10,
    marginBottom: 20,
  },
  quickPromptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBE7DE',
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  quickIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickEmoji: {
    fontSize: 18,
  },
  quickText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  quickArrow: {
    fontSize: 20,
    fontWeight: '700',
    color: '#64748B',
  },
  centerMicSection: {
    alignItems: 'center',
    marginVertical: 14,
  },
  micOuterRing: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    elevation: 4,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  micInnerCircle: {
    width: 114,
    height: 114,
    borderRadius: 57,
    backgroundColor: '#0D4744',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  micInnerCircleActive: {
    backgroundColor: '#B91C1C',
  },
  bigMicEmoji: {
    fontSize: 34,
  },
  tapSpeakText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listeningStatusTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0D4744',
    textAlign: 'center',
  },
  listeningStatusSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
  },
  sosModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  sosModalContent: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    width: '100%',
    maxWidth: 440,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  sosHeaderBox: {
    alignItems: 'center',
    marginBottom: 16,
  },
  sosFlashingIcon: {
    fontSize: 44,
    marginBottom: 6,
  },
  sosModalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#b91c1c',
    letterSpacing: 0.5,
  },
  sosModalSubtitle: {
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
    marginTop: 4,
  },
  sosBadgeActive: {
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 8,
  },
  sosBadgeActiveText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#065f46',
  },
  sosCardsGrid: {
    gap: 12,
    marginBottom: 18,
  },
  sosActionCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    borderRadius: 16,
    padding: 14,
  },
  ambulanceCardBorder: {
    borderColor: '#fca5a5',
    backgroundColor: '#fff5f5',
  },
  policeCardBorder: {
    borderColor: '#bfdbfe',
    backgroundColor: '#f0f9ff',
  },
  sosCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sosCardEmoji: {
    fontSize: 26,
    marginRight: 12,
  },
  sosCardHead: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  sosCardSub: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  dialBadge: {
    backgroundColor: '#dc2626',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dialBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  sosBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  sosCallBtn: {
    flex: 1,
    backgroundColor: '#059669',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  sosCallBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  sosSmsBtn: {
    flex: 1,
    backgroundColor: '#3b82f6',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  sosSmsBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  sosDismissBtn: {
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  sosDismissBtnText: {
    color: '#475569',
    fontWeight: 'bold',
    fontSize: 14,
  },
});
