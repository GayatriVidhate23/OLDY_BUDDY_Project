import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { theme } from '../../theme';
import { BigButton } from '../../components/BigButton';
import { fetchApi } from '../../services/api';
import { useAuth } from '../../store/auth';

interface Contact {
  id: number;
  name: string;
  phone_e164: string;
}

export default function FamilyScreen() {
  const { user } = useAuth();
  const router = useRouter();
  
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const elderId = user?.id;

  useEffect(() => {
    if (!elderId) return;
    loadContacts(true);
    const interval = setInterval(() => {
      loadContacts(false);
    }, 4000); // Check for newly added contacts every 4s
    return () => clearInterval(interval);
  }, [elderId]);

  const loadContacts = async (showLoading = true) => {
    if (!elderId) return;
    if (showLoading) setLoading(true);
    try {
      const data = await fetchApi(`/v1/elders/${elderId}/emergency-contacts`);
      setContacts(data || []);
    } catch (e: any) {
      if (showLoading) setErrorMsg(e.message || 'Could not load contacts.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const handleCall = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => {
      setErrorMsg('Could not open the phone dialer. Please try again.');
    });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title} allowFontScaling={true}>
        Emergency & Family Contacts
      </Text>
      <Text style={styles.subtitle} allowFontScaling={true}>
        Tap any contact below to call them immediately.
      </Text>

      {errorMsg ? <Text style={styles.error} allowFontScaling={true}>{errorMsg}</Text> : null}

      <ScrollView style={styles.listContainer} contentContainerStyle={{ paddingBottom: theme.spacing.xl }}>
        {loading ? (
          <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
        ) : contacts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>📞</Text>
            <Text style={styles.emptyText} allowFontScaling={true}>
              No emergency contacts added yet.
            </Text>
            <Text style={styles.emptySubText} allowFontScaling={true}>
              Your caregiver can add contacts from the Caregiver app.
            </Text>
          </View>
        ) : (
          contacts.map((contact) => (
            <View key={contact.id} style={styles.contactCard}>
              <View style={styles.contactInfo}>
                <Text style={styles.contactName} allowFontScaling={true}>
                  {contact.name}
                </Text>
                <Text style={styles.contactPhone} allowFontScaling={true}>
                  {contact.phone_e164}
                </Text>
              </View>
              <TouchableOpacity 
                style={styles.callBtn} 
                onPress={() => handleCall(contact.phone_e164)}
                activeOpacity={0.8}
              >
                <Text style={styles.callBtnText}>📞 Call</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </ScrollView>

      <BigButton title="Back to Home" onPress={() => router.back()} variant="secondary" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.xl,
    paddingTop: theme.spacing.xxl * 2,
  },
  title: {
    ...theme.typography.h1,
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: theme.spacing.xs,
  },
  subtitle: {
    fontSize: 16,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
  },
  listContainer: {
    flex: 1,
    marginBottom: theme.spacing.lg,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.xl,
    borderRadius: theme.roundness,
    alignItems: 'center',
    marginTop: 40,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: theme.spacing.md,
  },
  emptyText: {
    ...theme.typography.body,
    fontWeight: 'bold',
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  emptySubText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderRadius: theme.roundness,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    elevation: 2,
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  contactPhone: {
    fontSize: 16,
    color: theme.colors.primary,
    marginTop: 4,
    fontWeight: '600',
  },
  callBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 14,
    borderRadius: theme.roundness,
  },
  callBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 18,
  },
  error: {
    ...theme.typography.body,
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
  }
});
