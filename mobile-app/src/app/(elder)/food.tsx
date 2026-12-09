import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, TextInput, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

export default function CareScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const elderId = user?.id || 1;
  const rawName = user?.full_name?.split(' ')[0] || '';
  const elderName = !rawName || rawName.toLowerCase() === 'sunita' ? "Ma'am" : (rawName.endsWith('ji') ? rawName : `${rawName} ji`);

  const [customText, setCustomText] = useState('');
  const [sending, setSending] = useState(false);

  const handleSendRequest = async (requestTitle: string, defaultBody: string) => {
    try {
      setSending(true);
      await fetchApi(`/v1/elders/${elderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: defaultBody,
          kind: 'request',
        }),
      });
      Alert.alert(
        "Request Sent to Family! ✅",
        `Your "${requestTitle}" request has been delivered to your caregiver. They can see it in Caregiver Chat.`
      );
    } catch (e: any) {
      Alert.alert("Sending Error", e.message || "Could not deliver request to caregiver.");
    } finally {
      setSending(false);
    }
  };

  const handleSendCustom = async () => {
    const text = customText.trim();
    if (!text) return;
    try {
      setSending(true);
      await fetchApi(`/v1/elders/${elderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: `📝 Elder Request: ${text}`,
          kind: 'request',
        }),
      });
      setCustomText('');
      Alert.alert(
        "Note Sent! ✅",
        "Your custom request has been delivered to your family caregiver's chat."
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to send request.");
    } finally {
      setSending(false);
    }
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
          Tap any service below to request quick help from your family caregiver, {elderName}.
        </Text>

        {/* Family Chat Banner */}
        <TouchableOpacity 
          style={styles.chatHeroCard}
          onPress={() => router.push('/(elder)/messages')}
          activeOpacity={0.85}
        >
          <View style={styles.chatHeroIconWrap}>
            <Text style={styles.chatHeroIcon}>💬</Text>
          </View>
          <View style={styles.chatHeroTextCol}>
            <Text style={styles.chatHeroTitle}>Open Family Chat</Text>
            <Text style={styles.chatHeroSubtitle}>Chat and send messages directly to your caregiver</Text>
          </View>
          <Text style={styles.chatHeroArrow}>➔</Text>
        </TouchableOpacity>

        <View style={styles.cardList}>
          {/* Card 1: Grocery / Essentials */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleSendRequest(
              'Groceries / Essentials',
              `🛒 Grocery Request: ${elderName} requested groceries, fruits, milk, or daily necessities.`
            )}
            disabled={sending}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconWrap, { backgroundColor: '#E0F2FE' }]}>
              <Text style={styles.serviceIcon}>🛒</Text>
            </View>
            <View style={styles.serviceTextCol}>
              <Text style={styles.serviceTitle}>Order Groceries & Fruits</Text>
              <Text style={styles.serviceSub}>Send instant grocery request to caregiver chat</Text>
            </View>
            <Text style={styles.serviceArrow}>➔</Text>
          </TouchableOpacity>

          {/* Card 2: Doctor Appointment / Health */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleSendRequest(
              'Doctor Appointment',
              `🩺 Doctor Request: ${elderName} requested a health checkup / appointment with Dr. Verma.`
            )}
            disabled={sending}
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

          {/* Card 3: Warm Meal / Food */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleSendRequest(
              'Fresh Meal Request',
              `🍲 Meal Request: ${elderName} requested fresh lunch, dinner, or warm food.`
            )}
            disabled={sending}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconWrap, { backgroundColor: '#FFEDD5' }]}>
              <Text style={styles.serviceIcon}>🍲</Text>
            </View>
            <View style={styles.serviceTextCol}>
              <Text style={styles.serviceTitle}>Request Fresh Meal</Text>
              <Text style={styles.serviceSub}>Ask caregiver for lunch, dinner or warm soup</Text>
            </View>
            <Text style={styles.serviceArrow}>➔</Text>
          </TouchableOpacity>

          {/* Card 4: Medicine Refill */}
          <TouchableOpacity 
            style={styles.serviceCard}
            onPress={() => handleSendRequest(
              'Medicine Refill',
              `💊 Medicine Request: ${elderName} needs a refill for daily prescription medicines.`
            )}
            disabled={sending}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconWrap, { backgroundColor: '#F3E8FF' }]}>
              <Text style={styles.serviceIcon}>💊</Text>
            </View>
            <View style={styles.serviceTextCol}>
              <Text style={styles.serviceTitle}>Medicine Refill</Text>
              <Text style={styles.serviceSub}>Request pharmacy order or medication restock</Text>
            </View>
            <Text style={styles.serviceArrow}>➔</Text>
          </TouchableOpacity>
        </View>

        {/* Custom Request Box */}
        <View style={styles.customBox}>
          <Text style={styles.customTitle}>📝 Write Specific Request:</Text>
          <TextInput 
            style={styles.customInput}
            placeholder="e.g. Please bring 2L milk and fresh apples..."
            placeholderTextColor="#94A3B8"
            value={customText}
            onChangeText={setCustomText}
            multiline
          />
          <TouchableOpacity 
            style={[styles.sendCustomBtn, (!customText.trim() || sending) && styles.sendCustomBtnDisabled]}
            onPress={handleSendCustom}
            disabled={!customText.trim() || sending}
            activeOpacity={0.8}
          >
            {sending ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.sendCustomBtnText}>Send Request to Caregiver ➔</Text>
            )}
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
  chatHeroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D4744',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  chatHeroIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  chatHeroIcon: {
    fontSize: 24,
  },
  chatHeroTextCol: {
    flex: 1,
  },
  chatHeroTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  chatHeroSubtitle: {
    fontSize: 13,
    color: '#E2E8F0',
    marginTop: 2,
  },
  chatHeroArrow: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  customBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  customTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  customInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    fontSize: 15,
    color: '#0F172A',
    minHeight: 65,
    textAlignVertical: 'top',
    marginBottom: 12,
  },
  sendCustomBtn: {
    backgroundColor: '#0D4744',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCustomBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  sendCustomBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
