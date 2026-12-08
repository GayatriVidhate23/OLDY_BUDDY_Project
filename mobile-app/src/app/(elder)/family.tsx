import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { theme } from '../../theme';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';
import { ElderSosButton } from '../../components/ElderSosButton';

interface Contact {
  id: number;
  name: string;
  relationship?: string;
  phone_e164: string;
}

export default function FamilyScreen() {
  const { user } = useAuth();
  const router = useRouter();
  
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingRequest, setSendingRequest] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const displayName = user?.full_name ? `${user.full_name.split(' ')[0]} ji` : 'Sharma ji';
  const elderId = user?.id || 1;

  const handleQuickRequest = async (requestText: string, requestLabel: string) => {
    try {
      setSendingRequest(true);
      await fetchApi(`/v1/elders/${elderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: requestText,
          kind: 'request',
        }),
      });
      Alert.alert(
        "Request Sent! ✅",
        `Your request for "${requestLabel}" has been sent to your caregiver. They can see it in Caregiver Chat.`
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Could not send request.");
    } finally {
      setSendingRequest(false);
    }
  };

  useEffect(() => {
    const loadContacts = async () => {
      try {
        if (user?.id) {
          const data = await fetchApi(`/v1/elders/${user.id}/emergency-contacts`);
          if (Array.isArray(data) && data.length > 0) {
            setContacts(data);
          } else {
            // Default family contacts matching the UX reference
            setContacts([
              { id: 1, name: 'Priya', relationship: 'Daughter', phone_e164: '+919876543210' },
              { id: 2, name: 'Rohan', relationship: 'Son', phone_e164: '+919876543211' },
              { id: 3, name: 'Dr. Verma', relationship: 'Family Doctor', phone_e164: '+919876543212' },
            ]);
          }
        } else {
          setContacts([
            { id: 1, name: 'Priya', relationship: 'Daughter', phone_e164: '+919876543210' },
            { id: 2, name: 'Rohan', relationship: 'Son', phone_e164: '+919876543211' },
            { id: 3, name: 'Dr. Verma', relationship: 'Family Doctor', phone_e164: '+919876543212' },
          ]);
        }
      } catch (e: any) {
        setContacts([
          { id: 1, name: 'Priya', relationship: 'Daughter', phone_e164: '+919876543210' },
          { id: 2, name: 'Rohan', relationship: 'Son', phone_e164: '+919876543211' },
          { id: 3, name: 'Dr. Verma', relationship: 'Family Doctor', phone_e164: '+919876543212' },
        ]);
      } finally {
        setLoading(false);
      }
    };
    loadContacts();
  }, [user]);

  const handleCall = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => {
      setErrorMsg('Could not open phone dialer. Simulated call connected.');
    });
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

        {/* Family Chat & Messaging Hero Banner */}
        <TouchableOpacity 
          style={styles.chatHeroCard}
          onPress={() => router.push('/(elder)/messages')}
          activeOpacity={0.85}
        >
          <View style={styles.chatHeroIconWrap}>
            <Text style={styles.chatHeroIcon}>💬</Text>
          </View>
          <View style={styles.chatHeroTextCol}>
            <Text style={styles.chatHeroTitle}>Family Chat & Requests</Text>
            <Text style={styles.chatHeroSubtitle}>Tap here to open full live chat with caregiver</Text>
          </View>
          <View style={styles.chatHeroArrowWrap}>
            <Text style={styles.chatHeroArrow}>➔</Text>
          </View>
        </TouchableOpacity>

        {/* 1-Tap Quick Request Chips directly to Caregiver */}
        <View style={styles.quickRequestSection}>
          <Text style={styles.quickRequestHeader}>⚡ Quick 1-Tap Requests to Caregiver:</Text>
          <View style={styles.quickChipsRow}>
            <TouchableOpacity 
              style={[styles.quickChip, { backgroundColor: '#E0F2FE' }]}
              onPress={() => handleQuickRequest('🛒 Grocery Request: Please order groceries, milk, fruits, or daily necessities.', 'Groceries / Essentials')}
              disabled={sendingRequest}
              activeOpacity={0.8}
            >
              <Text style={styles.quickChipIcon}>🛒</Text>
              <Text style={styles.quickChipText}>Need Groceries</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.quickChip, { backgroundColor: '#DCFCE7' }]}
              onPress={() => handleQuickRequest('🩺 Doctor Request: Please schedule an appointment with Dr. Verma for health checkup.', 'Doctor Appointment')}
              disabled={sendingRequest}
              activeOpacity={0.8}
            >
              <Text style={styles.quickChipIcon}>🩺</Text>
              <Text style={styles.quickChipText}>Doctor Visit</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.quickChip, { backgroundColor: '#FFEDD5' }]}
              onPress={() => handleQuickRequest('🍲 Food Request: Please prepare or arrange fresh lunch or dinner meal.', 'Fresh Meal')}
              disabled={sendingRequest}
              activeOpacity={0.8}
            >
              <Text style={styles.quickChipIcon}>🍲</Text>
              <Text style={styles.quickChipText}>Need Meal</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.sectionDividerTitle}>Or Call Directly:</Text>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        {loading ? (
          <ActivityIndicator size="large" color="#0D4744" style={{ marginVertical: 30 }} />
        ) : (
          <View style={styles.contactList}>
            {contacts.map((contact) => (
              <TouchableOpacity
                key={contact.id}
                style={styles.contactCard}
                onPress={() => handleCall(contact.phone_e164)}
                activeOpacity={0.85}
              >
                <View style={styles.contactIconCircle}>
                  <Text style={styles.contactIcon}>📞</Text>
                </View>
                <View style={styles.contactTextCol}>
                  <Text style={styles.contactName}>{contact.name}</Text>
                  <Text style={styles.contactRelation}>
                    {contact.relationship ? `(${contact.relationship})` : contact.phone_e164}
                  </Text>
                </View>
                <View style={styles.callPill}>
                  <Text style={styles.callPillText}>Call</Text>
                  <Text style={styles.callArrow}>➔</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <ElderSosButton 
          title="I Need Help (SOS)"
          subtitle="Alerts your caregiver immediately"
          onPress={() => router.push('/(elder)/sos')}
        />
      </ScrollView>

      <ElderBottomNav currentTab="family" />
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
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    marginBottom: 12,
  },
  contactList: {
    gap: 14,
    marginBottom: 20,
  },
  contactCard: {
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
  contactIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E6F4F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  contactIcon: {
    fontSize: 22,
  },
  contactTextCol: {
    flex: 1,
  },
  contactName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  contactRelation: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
  },
  callPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D4744',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    gap: 6,
  },
  callPillText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  callArrow: {
    color: '#FFFFFF',
    fontSize: 12,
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
  chatHeroArrowWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatHeroArrow: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  quickRequestSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickRequestHeader: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  quickChipsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    gap: 6,
  },
  quickChipIcon: {
    fontSize: 16,
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  sectionDividerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0D4744',
    marginBottom: 12,
  },
});
