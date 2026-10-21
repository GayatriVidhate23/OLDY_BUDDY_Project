import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { theme } from '../../theme';
import { useAuth } from '../../store/auth';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

export default function TalkToBuddyScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ prompt?: string }>();

  const displayName = user?.full_name ? `${user.full_name.split(' ')[0]} ji` : 'Sharma ji';

  const [question, setQuestion] = useState('Buddy, what is the weather today?');
  const [reply, setReply] = useState(
    `It is a sunny 28°C outside, ${displayName}! A pleasant morning for a stroll in the garden.`
  );
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(true);

  useEffect(() => {
    if (params.prompt) {
      setQuestion(params.prompt);
      setReply(`This is Atorvastatin 20mg, prescribed by your doctor to keep your heart healthy and lower cholesterol. Take 1 tablet with warm water right after lunch.`);
      setIsSpeaking(true);
    }
  }, [params.prompt]);

  const handleMicTap = () => {
    if (!isListening) {
      setIsListening(true);
      setIsSpeaking(false);
      setTimeout(() => {
        setIsListening(false);
        setIsSpeaking(true);
        setQuestion("Did you set my reminder for heart medicine?");
        setReply(`Yes, ${displayName}! Your heart medicine reminder is set for 12:00 PM lunch time. I will announce it out loud!`);
      }, 3000);
    } else {
      setIsListening(false);
      setIsSpeaking(true);
    }
  };

  const handleQuickAsk = (type: 'medicine' | 'call' | 'news') => {
    setIsSpeaking(true);
    if (type === 'medicine') {
      setQuestion("When is my next medicine?");
      setReply(`Your next medicine is Atorvastatin 20mg at 12:00 PM today right after lunch.`);
    } else if (type === 'call') {
      router.push('/(elder)/family');
    } else if (type === 'news') {
      setQuestion("Tell me today's news");
      setReply(`Good news, ${displayName}! A pleasant sunny day in the city with pleasant air quality and peaceful afternoon weather.`);
    }
  };

  return (
    <View style={styles.screen}>
      <ElderHeader isSpeaking={isSpeaking} />

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Subheader: Home and Connected Status */}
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
        </View>

        {/* Voice status banner */}
        <View style={styles.voiceStatusBanner}>
          <View style={styles.orangePulseDot} />
          <Text style={styles.voiceStatusText}>
            {isListening ? "Listening to your voice..." : "Buddy is speaking..."}
          </Text>
          <Text style={styles.speakerEmoji}>🔊</Text>
        </View>

        {/* Conversation Box */}
        <View style={styles.chatCard}>
          {/* Elder Question */}
          <View style={styles.questionSection}>
            <View style={styles.askerRow}>
              <Text style={styles.askerIcon}>🗣️</Text>
              <Text style={styles.askerLabel}>{displayName} asked:</Text>
            </View>
            <Text style={styles.questionText}>"{question}"</Text>
          </View>

          {/* Buddy Answer Bubble (Dark Teal) */}
          <View style={styles.buddyBubble}>
            <View style={styles.bubbleTopRow}>
              <View style={styles.botRow}>
                <Text style={styles.botIcon}>🤖</Text>
                <Text style={styles.botLabel}>Buddy:</Text>
              </View>
              <TouchableOpacity 
                style={styles.replayBtn}
                onPress={() => setIsSpeaking(!isSpeaking)}
              >
                <Text style={styles.replayIcon}>🔄</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.bubbleAnswer}>"{reply}"</Text>

            {/* Audio Waveform Graphic */}
            <View style={styles.waveformRow}>
              <View style={[styles.waveBar, { height: 16, backgroundColor: '#F97316' }]} />
              <View style={[styles.waveBar, { height: 26, backgroundColor: '#FFFFFF' }]} />
              <View style={[styles.waveBar, { height: 34, backgroundColor: '#F97316' }]} />
              <View style={[styles.waveBar, { height: 22, backgroundColor: '#FFFFFF' }]} />
              <View style={[styles.waveBar, { height: 32, backgroundColor: '#F97316' }]} />
              <View style={[styles.waveBar, { height: 20, backgroundColor: '#FFFFFF' }]} />
              <View style={[styles.waveBar, { height: 14, backgroundColor: '#F97316' }]} />
            </View>
          </View>
        </View>

        {/* Quick Prompts Section */}
        <Text style={styles.quickAskHeader}>Or tap to ask quickly:</Text>
        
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
            <Text style={styles.quickText}>Medicine time?</Text>
            <Text style={styles.quickArrow}>›</Text>
          </TouchableOpacity>

          {/* Quick 2: Call daughter Priya */}
          <TouchableOpacity 
            style={styles.quickPromptCard}
            onPress={() => handleQuickAsk('call')}
            activeOpacity={0.8}
          >
            <View style={styles.quickIconCircle}>
              <Text style={styles.quickEmoji}>📞</Text>
            </View>
            <Text style={styles.quickText}>Call daughter Priya</Text>
            <Text style={styles.quickArrow}>›</Text>
          </TouchableOpacity>

          {/* Quick 3: Tell me today's news */}
          <TouchableOpacity 
            style={styles.quickPromptCard}
            onPress={() => handleQuickAsk('news')}
            activeOpacity={0.8}
          >
            <View style={styles.quickIconCircle}>
              <Text style={styles.quickEmoji}>📰</Text>
            </View>
            <Text style={styles.quickText}>Tell me today's news</Text>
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
            <View style={[styles.micInnerCircle, isListening && styles.micInnerCircleActive]}>
              <Text style={styles.bigMicEmoji}>🎙️</Text>
              <Text style={styles.tapSpeakText}>
                {isListening ? "Listening..." : "Tap Speak"}
              </Text>
            </View>
          </TouchableOpacity>

          <Text style={styles.listeningStatusTitle}>
            {isListening ? "Listening to you..." : "Listening to you"}
          </Text>
          <Text style={styles.listeningStatusSub}>
            Or speak naturally anytime
          </Text>
        </View>

        {/* SOS Emergency Button */}
        <ElderSosButton 
          title="I Need Help (SOS)"
          subtitle=""
          onPress={() => router.push('/(elder)/sos')}
        />
      </ScrollView>

      {/* Persistent Bottom Nav */}
      <ElderBottomNav currentTab="talk" />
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
  },
  homeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBE7DE',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
    gap: 8,
  },
  homeBtnIcon: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  homeBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  connectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E7F2EE',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 24,
    gap: 8,
    borderWidth: 1,
    borderColor: '#C6E3D8',
  },
  qrIcon: {
    fontSize: 16,
  },
  connectedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F97316',
  },
  connectedTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0D4744',
  },
  connectedSub: {
    fontSize: 10,
    color: '#C2410C',
    fontWeight: '600',
    marginTop: -2,
  },
  voiceStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFEDD5',
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 18,
    marginBottom: 16,
    gap: 8,
    alignSelf: 'center',
  },
  orangePulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#C2410C',
  },
  voiceStatusText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#9A3412',
  },
  speakerEmoji: {
    fontSize: 14,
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
    marginBottom: 20,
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
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 24,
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
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#165C58',
    justifyContent: 'center',
    alignItems: 'center',
  },
  replayIcon: {
    fontSize: 14,
  },
  bubbleAnswer: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 26,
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
    marginBottom: 24,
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
    fontSize: 16,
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
    marginBottom: 14,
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
    fontSize: 36,
  },
  tapSpeakText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listeningStatusTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0D4744',
  },
  listeningStatusSub: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 4,
  },
});
