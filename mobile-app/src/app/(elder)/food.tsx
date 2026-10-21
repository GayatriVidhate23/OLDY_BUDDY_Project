import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

export default function CareScreen() {
  const router = useRouter();

  const handleServiceTap = (title: string) => {
    Alert.alert("Request Sent", `We have sent your "${title}" request to your caregiver.`);
  };

  return (
    <View style={styles.screen}>
      <ElderHeader />

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Subheader: Home */}
        <View style={styles.subHeaderRow}>
          <TouchableOpacity 
            style={styles.homeBtn}
            onPress={() => router.replace('/(elder)/home')}
            activeOpacity={0.8}
          >
            <Text style={styles.homeBtnIcon}>←</Text>
            <Text style={styles.homeBtnText}>Home</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.pageTitle}>Care & Daily Support</Text>
        <Text style={styles.pageSubtitle}>
          Tap any service below to request quick help from your family caregiver.
        </Text>

        <View style={styles.cardList}>
          {/* Card 1: Warm Meal / Food */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleServiceTap('Fresh Meal Request')}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconWrap, { backgroundColor: '#FFEDD5' }]}>
              <Text style={styles.serviceIcon}>🍲</Text>
            </View>
            <View style={styles.serviceTextCol}>
              <Text style={styles.serviceTitle}>Request Fresh Meal</Text>
              <Text style={styles.serviceSub}>Ask caregiver for lunch, dinner or snack</Text>
            </View>
            <Text style={styles.serviceArrow}>➔</Text>
          </TouchableOpacity>

          {/* Card 2: Grocery / Essentials */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleServiceTap('Groceries / Essentials')}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconWrap, { backgroundColor: '#E0F2FE' }]}>
              <Text style={styles.serviceIcon}>🛒</Text>
            </View>
            <View style={styles.serviceTextCol}>
              <Text style={styles.serviceTitle}>Groceries & Fruits</Text>
              <Text style={styles.serviceSub}>Order milk, fruits, or daily necessities</Text>
            </View>
            <Text style={styles.serviceArrow}>➔</Text>
          </TouchableOpacity>

          {/* Card 3: Doctor Appointment / Health */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleServiceTap('Doctor Checkup')}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconWrap, { backgroundColor: '#DCFCE7' }]}>
              <Text style={styles.serviceIcon}>🩺</Text>
            </View>
            <View style={styles.serviceTextCol}>
              <Text style={styles.serviceTitle}>Doctor Appointment</Text>
              <Text style={styles.serviceSub}>Request health checkup with Dr. Verma</Text>
            </View>
            <Text style={styles.serviceArrow}>➔</Text>
          </TouchableOpacity>
        </View>

        <ElderSosButton 
          title="I Need Help (SOS)"
          subtitle="Alerts your caregiver immediately"
          onPress={() => router.push('/(elder)/sos')}
        />
      </ScrollView>

      <ElderBottomNav currentTab="care" />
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
  pageTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0D4744',
    fontFamily: 'serif',
    marginBottom: 4,
  },
  pageSubtitle: {
    fontSize: 15,
    color: '#64748B',
    marginBottom: 20,
    lineHeight: 22,
  },
  cardList: {
    gap: 14,
    marginBottom: 20,
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  serviceIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  serviceIcon: {
    fontSize: 24,
  },
  serviceTextCol: {
    flex: 1,
  },
  serviceTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  serviceSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  serviceArrow: {
    fontSize: 16,
    color: '#0D4744',
    fontWeight: '700',
  },
});
