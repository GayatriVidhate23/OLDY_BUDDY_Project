import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { useTranslation } from '../../i18n';

import { useAuth } from '../../store/auth';
import { fetchApi } from '../../services/api';

type SupportedLang = 'mr' | 'hi' | 'en';

export default function LanguageScreen() {
  const { setLang } = useTranslation();
  const { signIn } = useAuth();
  const router = useRouter();
  const [selectedLang, setSelectedLang] = useState<SupportedLang>('mr');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleContinue = async () => {
    try {
      setIsLoading(true);
      await setLang(selectedLang);
      
      // Auto-authenticate elder session with backend
      const formData = new URLSearchParams();
      formData.append('username', 'sunita@oldybuddy.com');
      formData.append('password', 'elder');
      const data = await fetchApi('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
      });
      if (data?.access_token) {
        await signIn(data.access_token, data.refresh_token);
      }
    } catch (e) {
      console.log('Elder auto-login fallback:', e);
    } finally {
      setIsLoading(false);
      router.replace('/(elder)/home');
    }
  };

  const handleVoiceSignIn = async () => {
    try {
      setIsLoading(true);
      await setLang(selectedLang);
      
      const formData = new URLSearchParams();
      formData.append('username', 'sunita@oldybuddy.com');
      formData.append('password', 'elder');
      const data = await fetchApi('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
      });
      if (data?.access_token) {
        await signIn(data.access_token, data.refresh_token);
      }
    } catch (e) {
      console.log('Voice auto-login fallback:', e);
    } finally {
      setIsLoading(false);
      router.replace('/(elder)/buddy');
    }
  };

  const handlePlayWelcomeAudio = () => {
    setIsPlayingAudio(true);
    setTimeout(() => {
      setIsPlayingAudio(false);
    }, 2500);
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      {/* Top Banner Card */}
      <View style={styles.topCard}>
        <View style={styles.topHeaderRow}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarEmoji}>👴👵</Text>
          </View>
          <View style={styles.welcomePill}>
            <Text style={styles.pillWave}>📶</Text>
            <Text style={styles.pillText}>Oldy Buddy</Text>
          </View>
          <Text style={styles.welcomeText} numberOfLines={1}>
            Welcome! स्वागत आ...
          </Text>
        </View>

        {/* Audio helper card */}
        <TouchableOpacity 
          style={styles.audioHelperCard}
          onPress={handlePlayWelcomeAudio}
          activeOpacity={0.8}
        >
          <View style={styles.audioSpeakerBtn}>
            <Text style={styles.audioSpeakerIcon}>🔊</Text>
          </View>
          <View style={styles.audioTextCol}>
            <Text style={styles.audioTitle}>Tap to Listen</Text>
            <Text style={styles.audioSub}>ऐकण्यासाठी येथे दाबा / सुनकर चुनें</Text>
          </View>
          <View style={styles.audioPlayBtn}>
            <Text style={styles.playIcon}>{isPlayingAudio ? '⏸️' : '▶'}</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Main Heading */}
      <View style={styles.headingSection}>
        <Text style={styles.mainTitle}>Choose Language</Text>
        <Text style={styles.regionalTitle}>भाषा निवडा / भाषा चुनें</Text>
        <Text style={styles.helperText}>
          Buddy will talk and listen in your preferred language.
        </Text>
      </View>

      {/* Language Options List */}
      <View style={styles.languageList}>
        {/* Marathi */}
        <TouchableOpacity
          style={[
            styles.langCard,
            selectedLang === 'mr' ? styles.langCardSelected : styles.langCardUnselected
          ]}
          onPress={() => setSelectedLang('mr')}
          activeOpacity={0.85}
        >
          <View style={[
            styles.badgeCircle, 
            selectedLang === 'mr' ? styles.badgeSelected : styles.badgeUnselected
          ]}>
            <Text style={[
              styles.badgeText, 
              selectedLang === 'mr' && styles.badgeTextSelected
            ]}>म</Text>
          </View>

          <View style={styles.langTextCol}>
            <Text style={[
              styles.langName, 
              selectedLang === 'mr' && styles.textWhite
            ]}>मराठी</Text>
            <Text style={[
              styles.langGreeting, 
              selectedLang === 'mr' ? styles.textWhiteMuted : styles.textDarkMuted
            ]}>नमस्कार! मी बडी.</Text>
          </View>

          <View style={[
            styles.radioCircle,
            selectedLang === 'mr' ? styles.radioSelected : styles.radioUnselected
          ]}>
            {selectedLang === 'mr' ? (
              <Text style={styles.checkIcon}>✓</Text>
            ) : null}
          </View>
        </TouchableOpacity>

        {/* Hindi */}
        <TouchableOpacity
          style={[
            styles.langCard,
            selectedLang === 'hi' ? styles.langCardSelected : styles.langCardUnselected
          ]}
          onPress={() => setSelectedLang('hi')}
          activeOpacity={0.85}
        >
          <View style={[
            styles.badgeCircle, 
            selectedLang === 'hi' ? styles.badgeSelected : styles.badgeUnselected
          ]}>
            <Text style={[
              styles.badgeText, 
              selectedLang === 'hi' && styles.badgeTextSelected
            ]}>हि</Text>
          </View>

          <View style={styles.langTextCol}>
            <Text style={[
              styles.langName, 
              selectedLang === 'hi' && styles.textWhite
            ]}>हिन्दी</Text>
            <Text style={[
              styles.langGreeting, 
              selectedLang === 'hi' ? styles.textWhiteMuted : styles.textDarkMuted
            ]}>नमस्ते! मैं बडी हूँ.</Text>
          </View>

          <View style={[
            styles.radioCircle,
            selectedLang === 'hi' ? styles.radioSelected : styles.radioUnselected
          ]}>
            {selectedLang === 'hi' ? (
              <Text style={styles.checkIcon}>✓</Text>
            ) : null}
          </View>
        </TouchableOpacity>

        {/* English */}
        <TouchableOpacity
          style={[
            styles.langCard,
            selectedLang === 'en' ? styles.langCardSelected : styles.langCardUnselected
          ]}
          onPress={() => setSelectedLang('en')}
          activeOpacity={0.85}
        >
          <View style={[
            styles.badgeCircle, 
            selectedLang === 'en' ? styles.badgeSelected : styles.badgeUnselected
          ]}>
            <Text style={[
              styles.badgeText, 
              selectedLang === 'en' && styles.badgeTextSelected
            ]}>En</Text>
          </View>

          <View style={styles.langTextCol}>
            <Text style={[
              styles.langName, 
              selectedLang === 'en' && styles.textWhite
            ]}>English</Text>
            <Text style={[
              styles.langGreeting, 
              selectedLang === 'en' ? styles.textWhiteMuted : styles.textDarkMuted
            ]}>Hello! I am Buddy.</Text>
          </View>

          <View style={[
            styles.radioCircle,
            selectedLang === 'en' ? styles.radioSelected : styles.radioUnselected
          ]}>
            {selectedLang === 'en' ? (
              <Text style={styles.checkIcon}>✓</Text>
            ) : null}
          </View>
        </TouchableOpacity>
      </View>

      {/* Security Note Card */}
      <View style={styles.securityCard}>
        <Text style={styles.securityIcon}>🛡️</Text>
        <Text style={styles.securityText}>
          <Text style={styles.boldText}>No password to remember.</Text> We send a simple one-touch voice code or SMS to your family.
        </Text>
      </View>

      {/* Voice Sign-in Orange CTA */}
      <TouchableOpacity 
        style={styles.voiceButton}
        onPress={handleVoiceSignIn}
        activeOpacity={0.85}
      >
        <Text style={styles.micIcon}>🎙️</Text>
        <View style={styles.voiceTextCol}>
          <Text style={styles.voiceBtnTitle}>Sign in with Voice</Text>
          <Text style={styles.voiceBtnSub}>
            फक्त म्हणा "हॅलो बडी" / Just say "Hello Buddy"
          </Text>
        </View>
      </TouchableOpacity>

      {/* Primary Continue Button */}
      <TouchableOpacity 
        style={styles.continueButton}
        onPress={handleContinue}
        activeOpacity={0.85}
      >
        <Text style={styles.continueText}>पुढे जा / Continue</Text>
        <Text style={styles.arrowIcon}>➔</Text>
      </TouchableOpacity>

      {/* Caregiver Bottom Card */}
      <TouchableOpacity 
        style={styles.caregiverCard}
        onPress={() => router.push('/(auth)/login')}
        activeOpacity={0.8}
      >
        <Text style={styles.caregiverIcon}>👥</Text>
        <View style={styles.caregiverTextCol}>
          <Text style={styles.caregiverTitle}>Family Caregiver?</Text>
          <Text style={styles.caregiverSub}>पालक किंवा कुटुंब Sign in here</Text>
        </View>
        <Text style={styles.chevronIcon}>›</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#FBF9F5',
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 40,
  },
  topCard: {
    backgroundColor: '#F3EFE6',
    borderRadius: 24,
    padding: 16,
    marginBottom: 24,
  },
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarEmoji: {
    fontSize: 20,
  },
  welcomePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    gap: 4,
  },
  pillWave: {
    fontSize: 10,
    color: '#FFFFFF',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  welcomeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
    flex: 1,
  },
  audioHelperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  audioSpeakerBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  audioSpeakerIcon: {
    fontSize: 20,
  },
  audioTextCol: {
    flex: 1,
  },
  audioTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  audioSub: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
    lineHeight: 18,
  },
  audioPlayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#C2410C',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  playIcon: {
    fontSize: 12,
    color: '#C2410C',
    marginLeft: 2,
  },
  headingSection: {
    marginBottom: 20,
  },
  mainTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0D4744',
    letterSpacing: -0.5,
  },
  regionalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0D4744',
    marginTop: 4,
  },
  helperText: {
    fontSize: 15,
    color: '#64748B',
    marginTop: 8,
    lineHeight: 22,
  },
  languageList: {
    gap: 12,
    marginBottom: 20,
  },
  langCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  langCardSelected: {
    backgroundColor: '#0D4744',
  },
  langCardUnselected: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8E3D9',
  },
  badgeCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  badgeSelected: {
    backgroundColor: '#165C58',
  },
  badgeUnselected: {
    backgroundColor: '#F1F5F9',
  },
  badgeText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1E293B',
  },
  badgeTextSelected: {
    color: '#FFFFFF',
  },
  langTextCol: {
    flex: 1,
  },
  langName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  langGreeting: {
    fontSize: 13,
    marginTop: 2,
  },
  textWhite: {
    color: '#FFFFFF',
  },
  textWhiteMuted: {
    color: '#E2E8F0',
  },
  textDarkMuted: {
    color: '#64748B',
  },
  radioCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioSelected: {
    backgroundColor: '#FFFFFF',
  },
  radioUnselected: {
    borderWidth: 2,
    borderColor: '#94A3B8',
  },
  checkIcon: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0D4744',
  },
  securityCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F5F2EB',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 12,
  },
  securityIcon: {
    fontSize: 18,
    color: '#B45309',
  },
  securityText: {
    flex: 1,
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
  },
  boldText: {
    fontWeight: '700',
    color: '#1E293B',
  },
  voiceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    borderRadius: 30,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginBottom: 12,
    elevation: 3,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    gap: 14,
  },
  micIcon: {
    fontSize: 24,
  },
  voiceTextCol: {
    flex: 1,
  },
  voiceBtnTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  voiceBtnSub: {
    fontSize: 12,
    color: '#FFEEDD',
    marginTop: 2,
  },
  continueButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D4744',
    borderRadius: 30,
    paddingVertical: 16,
    marginBottom: 20,
    gap: 10,
    elevation: 3,
    shadowColor: '#0D4744',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  continueText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  arrowIcon: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  caregiverCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBE7DE',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  caregiverIcon: {
    fontSize: 22,
  },
  caregiverTextCol: {
    flex: 1,
  },
  caregiverTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  caregiverSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  chevronIcon: {
    fontSize: 20,
    color: '#64748B',
    fontWeight: '700',
  },
});
