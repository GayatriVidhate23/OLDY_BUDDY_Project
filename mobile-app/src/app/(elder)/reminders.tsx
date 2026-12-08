import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { useAuth } from '../../store/auth';
import { fetchApi } from '../../services/api';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

export default function RemindersScreen() {
  const { user } = useAuth();
  const router = useRouter();
  
  const [hasTakenUpNext, setHasTakenUpNext] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const displayName = user?.full_name ? `${user.full_name.split(' ')[0]} ji` : 'Sharma ji';

  const handleSpeakReminders = () => {
    setSpeaking(true);
    Alert.alert(
      "Buddy Speaks",
      `"Namaste, ${displayName}! It is time for your afternoon heart medicine. Please take one tablet of Atorvastatin 20mg with warm water."`,
      [{ text: "OK", onPress: () => setSpeaking(false) }]
    );
  };

  const handleMarkTaken = async () => {
    setHasTakenUpNext(true);
    Alert.alert("Recorded!", "Thank you! We have notified your caregiver that you took your 12:00 PM heart medicine.");
    try {
      if (user?.id) {
        await fetchApi(`/v1/elders/${user.id}/activities`, {
          method: 'POST',
          body: JSON.stringify({
            activity_type: 'REMINDER',
            description: 'Heart Medicine acknowledged at lunch time',
            status: 'COMPLETED'
          })
        }).catch(() => {});
      }
    } catch {}
  };

  return (
    <View style={styles.screen}>
      <ElderHeader isSpeaking={speaking} onPressSpeaker={handleSpeakReminders} />

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Subheader Bar with Home & Tap to Hear */}
        <View style={styles.subHeaderRow}>
          <TouchableOpacity 
            style={styles.homeBtn}
            onPress={() => router.replace('/(elder)/home')}
            activeOpacity={0.8}
          >
            <Text style={styles.homeBtnIcon}>←</Text>
            <Text style={styles.homeBtnText}>Home</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.hearBtn}
            onPress={handleSpeakReminders}
            activeOpacity={0.8}
          >
            <Text style={styles.hearBtnIcon}>🔊</Text>
            <View>
              <Text style={styles.hearBtnTitle}>Tap to Hear</Text>
              <Text style={styles.hearBtnSub}>Buddy speaks</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Date Line */}
        <View style={styles.dateLine}>
          <Text style={styles.calendarIcon}>📅</Text>
          <Text style={styles.dateText}>Today: Thursday, Oct 24</Text>
        </View>

        {/* Section Title */}
        <Text style={styles.pageTitle}>My Reminders</Text>
        <Text style={styles.pageSubtitle}>
          Namaste, {displayName}! Here is your medicine schedule for today.
        </Text>

        {/* Hero Card: UP NEXT */}
        <View style={styles.heroCard}>
          {/* Badge */}
          <View style={styles.heroBadgeRow}>
            <View style={styles.upNextBadge}>
              <Text style={styles.alarmIcon}>⏰</Text>
              <Text style={styles.upNextText}>UP NEXT AT 12:00 PM</Text>
            </View>
            <Text style={styles.lunchTimeText}>Lunch Time</Text>
          </View>

          {/* Medicine Title Row */}
          <View style={styles.medicineTitleRow}>
            <View style={styles.pillBoxPeach}>
              <Text style={styles.pillIcon}>💊</Text>
            </View>
            <View style={styles.medNameCol}>
              <Text style={styles.medTitle}>Heart Medicine</Text>
              <Text style={styles.medSub}>(Atorvastatin 20mg)</Text>
            </View>
          </View>

          {/* Water Instruction Box */}
          <View style={styles.instructionBox}>
            <Text style={styles.dropIcon}>💧</Text>
            <Text style={styles.instructionText}>
              Take 1 tablet with a full glass of warm water, right after your lunch.
            </Text>
          </View>

          {/* Pill Visual Card */}
          <View style={styles.visualCard}>
            <Text style={styles.visualEmoji}>🍵 💊</Text>
            <View style={styles.looksLikeBadge}>
              <Text style={styles.eyeIcon}>👁</Text>
              <Text style={styles.looksLikeText}>Looks like this</Text>
            </View>
          </View>

          {/* Action Button: I Have Taken This */}
          <TouchableOpacity 
            style={[styles.takenButton, hasTakenUpNext && styles.takenButtonDone]}
            onPress={handleMarkTaken}
            activeOpacity={0.85}
          >
            <Text style={styles.checkIconWhite}>✓</Text>
            <Text style={styles.takenButtonText}>
              {hasTakenUpNext ? "Taken at 12:05 PM" : "I Have Taken This"}
            </Text>
          </TouchableOpacity>

          {/* Helper Ask Buddy link */}
          <TouchableOpacity 
            style={styles.askBuddyRow}
            onPress={() => router.push({ pathname: '/(elder)/buddy', params: { prompt: 'What is this heart medicine for?' } })}
            activeOpacity={0.7}
          >
            <Text style={styles.helpQuestionIcon}>❓</Text>
            <Text style={styles.askBuddyText}>Ask Buddy: "What is this for?"</Text>
          </TouchableOpacity>
        </View>

        {/* Section: All Today's Reminders */}
        <View style={styles.allSectionHeader}>
          <Text style={styles.allSectionTitle}>All Today's Reminders</Text>
          <Text style={styles.totalBadge}>4 Total</Text>
        </View>

        {/* Schedule Cards */}
        <View style={styles.timelineList}>
          {/* 1. Morning - 8:00 AM (Completed) */}
          <View style={styles.scheduleCard}>
            <View style={styles.scheduleTopRow}>
              <View style={styles.timeCluster}>
                <Text style={styles.sunIcon}>☀️</Text>
                <Text style={styles.schedTime}>8:00 AM • Morning</Text>
              </View>
              <View style={styles.completedBadge}>
                <Text style={styles.completedText}>✓ Completed</Text>
              </View>
            </View>
            <View style={styles.scheduleBody}>
              <View style={styles.schedTextCol}>
                <Text style={styles.schedMedTitle}>Blood Pressure Pill</Text>
                <Text style={styles.schedDosage}>Telmisartan 40mg • 1 tablet</Text>
                <Text style={styles.schedStatusNote}>🕒 Taken at 8:15 AM with breakfast</Text>
              </View>
              <View style={styles.doneCheckCircle}>
                <Text style={styles.doneCheckMark}>✓</Text>
              </View>
            </View>
          </View>

          {/* 2. Afternoon - 12:00 PM (Due Now) */}
          <View style={[styles.scheduleCard, styles.dueNowBorder]}>
            <View style={styles.scheduleTopRow}>
              <View style={styles.timeCluster}>
                <Text style={styles.sunIcon}>⛅</Text>
                <Text style={styles.schedTime}>12:00 PM • Afternoon</Text>
              </View>
              <View style={styles.dueNowBadge}>
                <Text style={styles.dueNowText}>⏳ Due Now</Text>
              </View>
            </View>
            <View style={styles.scheduleBody}>
              <View style={styles.schedTextCol}>
                <Text style={styles.schedMedTitle}>Heart Medicine</Text>
                <Text style={styles.schedDosage}>Atorvastatin 20mg • 1 tablet</Text>
                <Text style={styles.schedStatusNote}>Take right after lunch with water.</Text>
              </View>
              <View style={styles.clockCircle}>
                <Text style={styles.clockIcon}>🕒</Text>
              </View>
            </View>
          </View>

          {/* 3. Dinner - 8:30 PM (Upcoming) */}
          <View style={styles.scheduleCard}>
            <View style={styles.scheduleTopRow}>
              <View style={styles.timeCluster}>
                <Text style={styles.sunIcon}>🌙</Text>
                <Text style={styles.schedTime}>8:30 PM • Dinner</Text>
              </View>
              <View style={styles.upcomingBadge}>
                <Text style={styles.upcomingText}>Upcoming</Text>
              </View>
            </View>
            <View style={styles.scheduleBody}>
              <View style={styles.schedTextCol}>
                <Text style={styles.schedMedTitle}>Diabetes Pill</Text>
                <Text style={styles.schedDosage}>Metformin 500mg • 1 tablet</Text>
                <Text style={styles.schedStatusNote}>Take with first bite of dinner.</Text>
              </View>
              <View style={styles.greyCircleIcon}>
                <Text>💊</Text>
              </View>
            </View>
          </View>

          {/* 4. Bedtime - 10:00 PM (Upcoming) */}
          <View style={styles.scheduleCard}>
            <View style={styles.scheduleTopRow}>
              <View style={styles.timeCluster}>
                <Text style={styles.sunIcon}>🛌</Text>
                <Text style={styles.schedTime}>10:00 PM • Bedtime</Text>
              </View>
              <View style={styles.upcomingBadge}>
                <Text style={styles.upcomingText}>Upcoming</Text>
              </View>
            </View>
            <View style={styles.scheduleBody}>
              <View style={styles.schedTextCol}>
                <Text style={styles.schedMedTitle}>Eye Drops & Warm Milk</Text>
                <Text style={styles.schedDosage}>Lubricant Drops • 2 drops in both eyes</Text>
                <Text style={styles.schedStatusNote}>Use drops 10 minutes before sleeping.</Text>
              </View>
              <View style={styles.greyCircleIcon}>
                <Text>👁</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Relax Card */}
        <View style={styles.relaxCard}>
          <View style={styles.bellWrap}>
            <Text style={styles.bellIcon}>🔔</Text>
          </View>
          <View style={styles.relaxTextCol}>
            <Text style={styles.relaxTitle}>Relax, {displayName}</Text>
            <Text style={styles.relaxSub}>
              Buddy announces every pill out loud when it is time. You will never miss one!
            </Text>
          </View>
        </View>

        {/* SOS Emergency Button */}
        <ElderSosButton 
          title="I NEED HELP (SOS)"
          subtitle="Instantly calls your son Rohan & alerts Dr. Verma"
          onPress={() => router.push('/(elder)/sos')}
        />
      </ScrollView>

      {/* Bottom Nav */}
      <ElderBottomNav currentTab="reminders" />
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
    marginBottom: 16,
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
  hearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFEDD5',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 24,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  hearBtnIcon: {
    fontSize: 20,
  },
  hearBtnTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#9A3412',
  },
  hearBtnSub: {
    fontSize: 11,
    color: '#C2410C',
    fontWeight: '500',
  },
  dateLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  calendarIcon: {
    fontSize: 14,
  },
  dateText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#78716C',
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: '#0D4744',
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    fontSize: 15,
    color: '#475569',
    marginTop: 4,
    marginBottom: 20,
    lineHeight: 22,
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EFECE6',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    marginBottom: 28,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  upNextBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
  },
  alarmIcon: {
    fontSize: 12,
  },
  upNextText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  lunchTimeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#78716C',
  },
  medicineTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  pillBoxPeach: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillIcon: {
    fontSize: 24,
  },
  medNameCol: {
    flex: 1,
  },
  medTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  medSub: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
  },
  instructionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    gap: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dropIcon: {
    fontSize: 16,
    marginTop: 2,
  },
  instructionText: {
    flex: 1,
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    fontWeight: '500',
  },
  visualCard: {
    height: 140,
    backgroundColor: '#F8F6F0',
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
    position: 'relative',
    overflow: 'hidden',
  },
  visualEmoji: {
    fontSize: 54,
  },
  looksLikeBadge: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 6,
  },
  eyeIcon: {
    fontSize: 12,
  },
  looksLikeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  takenButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D4744',
    borderRadius: 30,
    paddingVertical: 16,
    gap: 10,
    elevation: 3,
    shadowColor: '#0D4744',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    marginBottom: 12,
  },
  takenButtonDone: {
    backgroundColor: '#059669',
  },
  checkIconWhite: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  takenButtonText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  askBuddyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F2EA',
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 16,
    gap: 8,
  },
  helpQuestionIcon: {
    fontSize: 14,
  },
  askBuddyText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  allSectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  allSectionTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0D4744',
  },
  totalBadge: {
    fontSize: 13,
    color: '#78716C',
    fontWeight: '600',
  },
  timelineList: {
    gap: 12,
    marginBottom: 20,
  },
  scheduleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFECE6',
    elevation: 1,
  },
  dueNowBorder: {
    borderColor: '#F97316',
    borderWidth: 1.5,
  },
  scheduleTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  timeCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sunIcon: {
    fontSize: 14,
  },
  schedTime: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  completedBadge: {
    backgroundColor: '#CFFAFE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  completedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0E7490',
  },
  dueNowBadge: {
    backgroundColor: '#FFEDD5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dueNowText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C2410C',
  },
  upcomingBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  upcomingText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  scheduleBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  schedTextCol: {
    flex: 1,
  },
  schedMedTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  schedDosage: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  schedStatusNote: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '500',
    marginTop: 6,
  },
  doneCheckCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#D1FAE5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  doneCheckMark: {
    color: '#059669',
    fontSize: 16,
    fontWeight: '900',
  },
  clockCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clockIcon: {
    fontSize: 16,
  },
  greyCircleIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  relaxCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D4744',
    borderRadius: 22,
    padding: 18,
    gap: 14,
    marginBottom: 8,
  },
  bellWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#165C58',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellIcon: {
    fontSize: 22,
  },
  relaxTextCol: {
    flex: 1,
  },
  relaxTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  relaxSub: {
    fontSize: 13,
    color: '#CCFBF1',
    lineHeight: 18,
    marginTop: 4,
  },
});
