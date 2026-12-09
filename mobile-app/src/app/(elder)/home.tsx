import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { useAuth } from '../../store/auth';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

export default function ElderHomeScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hours = currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  const timeParts = hours.split(' ');
  const timeNumber = timeParts[0];
  const amPm = timeParts[1] || 'AM';

  const dayOfWeek = currentTime.toLocaleDateString('en-US', { weekday: 'long' });
  const monthDay = currentTime.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // Display polite honorific instead of hardcoded personal name
  const rawName = user?.full_name?.split(' ')[0] || '';
  const displayName = !rawName || rawName.toLowerCase() === 'sunita' ? "Ma'am" : (rawName.endsWith('ji') ? rawName : `${rawName} ji`);

  return (
    <View style={styles.screen}>
      <ElderHeader isSpeaking={false} />

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Greeting with Avatar */}
        <View style={styles.greetingRow}>
          <View style={styles.greetingTextCol}>
            <Text style={styles.greetingTitle}>Good morning,</Text>
            <Text style={styles.greetingName}>{displayName}</Text>
          </View>
          <View style={styles.avatarWrap}>
            <Text style={styles.avatarEmoji}>👵</Text>
          </View>
        </View>

        {/* Date and Listening Status Card */}
        <View style={styles.clockCard}>
          <View style={styles.timeRow}>
            {/* Left Column: 10:15 on top, AM below */}
            <View style={styles.timeCol}>
              <Text style={styles.timeNumber}>{timeNumber}</Text>
              <Text style={styles.amPmText}>{amPm}</Text>
            </View>

            {/* Right Column: Thursday, Oct on top, 24 below */}
            <View style={styles.dateCol}>
              <Text style={styles.dateText}>{dayOfWeek}, {monthDay.split(' ')[0]}</Text>
              <Text style={styles.dateDayNumber}>{monthDay.split(' ')[1] || currentTime.getDate()}</Text>
            </View>
          </View>

          {/* Listening Pill */}
          <View style={styles.listeningPill}>
            <View style={styles.listeningDot} />
            <Text style={styles.listeningText}>Buddy is listening...</Text>
          </View>
        </View>

        {/* Action Cards */}
        <View style={styles.actionCardsSection}>
          {/* 1. Talk to Buddy (Dark Teal Hero Card) */}
          <TouchableOpacity 
            style={[styles.actionCard, styles.actionCardTeal]}
            onPress={() => router.push('/(elder)/buddy')}
            activeOpacity={0.85}
          >
            <View style={styles.tealIconCircle}>
              <Text style={styles.tealCardIcon}>🎙️</Text>
            </View>
            <View style={styles.actionCardTextCol}>
              <Text style={styles.actionCardTitleWhite}>Talk to Buddy</Text>
              <Text style={styles.actionCardSubWhite}>Tap or say "Hello Buddy"</Text>
            </View>
            <View style={styles.actionCardArrowCircleTeal}>
              <Text style={styles.actionCardArrowWhite}>➔</Text>
            </View>
          </TouchableOpacity>

          {/* 2. Family Chat & Requests (Warm Lavender Card) */}
          <TouchableOpacity 
            style={styles.actionCard}
            onPress={() => router.push('/(elder)/messages')}
            activeOpacity={0.85}
          >
            <View style={[styles.peachIconCircle, { backgroundColor: '#EDE9FE' }]}>
              <Text style={styles.peachCardIcon}>💬</Text>
            </View>
            <View style={styles.actionCardTextCol}>
              <Text style={styles.actionCardTitleDark}>Family Chat & Requests</Text>
              <Text style={styles.peachSubText}>Ask for groceries, doctor visit or chat</Text>
            </View>
            <View style={styles.actionCardArrowCircle}>
              <Text style={styles.actionCardArrowDark}>➔</Text>
            </View>
          </TouchableOpacity>

          {/* 3. My Reminders (Warm Peach Card) */}
          <TouchableOpacity 
            style={styles.actionCard}
            onPress={() => router.push('/(elder)/reminders')}
            activeOpacity={0.85}
          >
            <View style={styles.peachIconCircle}>
              <Text style={styles.peachCardIcon}>🔔</Text>
            </View>
            <View style={styles.actionCardTextCol}>
              <Text style={styles.actionCardTitleDark}>My Reminders</Text>
              <Text style={styles.peachSubText}>Daily medicines & schedule</Text>
            </View>
            <View style={styles.actionCardArrowCircle}>
              <Text style={styles.actionCardArrowDark}>➔</Text>
            </View>
          </TouchableOpacity>

          {/* 4. Call Family & Doctor (Light Cyan Card) */}
          <TouchableOpacity 
            style={styles.actionCard}
            onPress={() => router.push('/(elder)/family')}
            activeOpacity={0.85}
          >
            <View style={styles.cyanIconCircle}>
              <Text style={styles.cyanCardIcon}>📞</Text>
            </View>
            <View style={styles.actionCardTextCol}>
              <Text style={styles.actionCardTitleDark}>Call Family & Doctor</Text>
              <Text style={styles.cyanSubText}>Call Priya (Daughter) or Dr. Verma</Text>
            </View>
            <View style={styles.actionCardArrowCircle}>
              <Text style={styles.actionCardArrowDark}>➔</Text>
            </View>
          </TouchableOpacity>

          {/* 5. Care & Daily Support (Warm Gold Card) */}
          <TouchableOpacity 
            style={styles.actionCard}
            onPress={() => router.push('/(elder)/food')}
            activeOpacity={0.85}
          >
            <View style={[styles.cyanIconCircle, { backgroundColor: '#FEF3C7' }]}>
              <Text style={styles.cyanCardIcon}>🤲</Text>
            </View>
            <View style={styles.actionCardTextCol}>
              <Text style={styles.actionCardTitleDark}>Care & Daily Support</Text>
              <Text style={styles.cyanSubText}>Order groceries, meal, or doctor checkup</Text>
            </View>
            <View style={styles.actionCardArrowCircle}>
              <Text style={styles.actionCardArrowDark}>➔</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* SOS Emergency Button */}
        <ElderSosButton 
          title="I Need Help"
          subtitle="Alerts your caregiver immediately"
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
  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  greetingTextCol: {
    flex: 1,
  },
  greetingTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0D4744',
    letterSpacing: -0.5,
  },
  greetingName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0D4744',
    marginTop: -2,
    letterSpacing: -0.5,
  },
  avatarWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F5F2EA',
    borderWidth: 2,
    borderColor: '#E8E3D9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarEmoji: {
    fontSize: 32,
  },
  clockCard: {
    backgroundColor: '#F4F0E6',
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  timeCol: {
    alignItems: 'flex-start',
  },
  timeNumber: {
    fontSize: 40,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -1,
  },
  amPmText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#64748B',
    marginTop: 2,
  },
  dateCol: {
    alignItems: 'flex-start',
  },
  dateText: {
    fontSize: 22,
    color: '#0F172A',
    fontWeight: '700',
    fontFamily: 'serif',
  },
  dateDayNumber: {
    fontSize: 34,
    color: '#0F172A',
    fontWeight: '800',
    marginTop: 2,
  },
  listeningPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBE6DC',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
    gap: 8,
  },
  listeningDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#C2410C',
  },
  listeningText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  actionCardsSection: {
    gap: 14,
    marginBottom: 8,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    borderWidth: 1,
    borderColor: '#F0ECE4',
  },
  actionCardTeal: {
    backgroundColor: '#0D4744',
    borderColor: '#0D4744',
  },
  tealIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#083331',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  tealCardIcon: {
    fontSize: 24,
  },
  peachIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  peachCardIcon: {
    fontSize: 22,
  },
  cyanIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#CFFAFE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  cyanCardIcon: {
    fontSize: 22,
  },
  actionCardTextCol: {
    flex: 1,
  },
  actionCardTitleWhite: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionCardSubWhite: {
    fontSize: 14,
    color: '#A7F3D0',
    marginTop: 2,
  },
  actionCardTitleDark: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  peachSubText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C2410C',
    marginTop: 2,
  },
  cyanSubText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0369A1',
    marginTop: 2,
  },
  actionCardArrowCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1EFE9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionCardArrowDark: {
    fontSize: 16,
    color: '#334155',
    fontWeight: '700',
  },
  actionCardArrowCircleTeal: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#165C58',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionCardArrowWhite: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
