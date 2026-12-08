import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Linking, Alert as RNAlert } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { BigButton } from '../../components/BigButton';
import { fetchApi } from '../../services/api';

type SOSState = 'OPTIONS' | 'SENDING' | 'SUCCESS' | 'ERROR';

export default function SOSScreen() {
  const router = useRouter();
  
  const [sosState, setSosState] = useState<SOSState>('OPTIONS');
  const [selectedType, setSelectedType] = useState<string>('general');
  const [errorMsg, setErrorMsg] = useState('');
  const [alertId, setAlertId] = useState<number | null>(null);

  const handleTriggerSOS = async (type: 'police' | 'doctor' | 'family' | 'general', phoneToDial?: string) => {
    setSelectedType(type);
    setSosState('SENDING');
    setErrorMsg('');

    try {
      const resp = await fetchApi('/v1/sos', {
        method: 'POST',
        body: JSON.stringify({ type }),
      });
      if (resp?.alert_id) {
        setAlertId(resp.alert_id);
      }
      setSosState('SUCCESS');

      // If a dial number is specified, automatically launch phone dialer
      if (phoneToDial) {
        setTimeout(() => {
          Linking.openURL(`tel:${phoneToDial}`).catch(() => {
            RNAlert.alert('Calling Emergency', `Dial directly: ${phoneToDial}`);
          });
        }, 500);
      }
    } catch (e: any) {
      setSosState('ERROR');
      setErrorMsg(e.message || 'Could not connect. Please try calling directly below.');
    }
  };

  const handleCancelSOS = async () => {
    if (alertId) {
      try {
        await fetchApi(`/v1/alerts/${alertId}/verify`, {
          method: 'POST',
          body: JSON.stringify({ safe: true }),
        });
      } catch (e) {
        console.log('Error verifying safe', e);
      }
    }
    router.replace('/(elder)/home');
  };

  const renderContent = () => {
    switch (sosState) {
      case 'OPTIONS':
        return (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <Text style={styles.title} allowFontScaling={true}>
              🚨 Emergency SOS
            </Text>
            <Text style={styles.subtitle} allowFontScaling={true}>
              Who do you need right now? Tap any button to call and send an instant alert.
            </Text>

            <View style={styles.sosCardContainer}>
              {/* Option 1: Police */}
              <TouchableOpacity 
                style={[styles.sosCard, styles.policeCard]}
                onPress={() => handleTriggerSOS('police', '112')}
                activeOpacity={0.85}
              >
                <View style={styles.sosIconContainer}>
                  <Text style={styles.sosIcon}>👮</Text>
                </View>
                <View style={styles.sosCardText}>
                  <Text style={styles.sosCardTitle}>Call Police (पुलिस)</Text>
                  <Text style={styles.sosCardDesc}>Emergency helpline • Dial 112</Text>
                </View>
                <View style={styles.callBadge}>
                  <Text style={styles.callBadgeText}>CALL 112</Text>
                </View>
              </TouchableOpacity>

              {/* Option 2: Doctor / Ambulance */}
              <TouchableOpacity 
                style={[styles.sosCard, styles.doctorCard]}
                onPress={() => handleTriggerSOS('doctor', '108')}
                activeOpacity={0.85}
              >
                <View style={styles.sosIconContainer}>
                  <Text style={styles.sosIcon}>🩺</Text>
                </View>
                <View style={styles.sosCardText}>
                  <Text style={styles.sosCardTitle}>Call Doctor / Ambulance (डॉक्टर)</Text>
                  <Text style={styles.sosCardDesc}>Medical emergency • Dial 108</Text>
                </View>
                <View style={styles.callBadge}>
                  <Text style={styles.callBadgeText}>CALL 108</Text>
                </View>
              </TouchableOpacity>

              {/* Option 3: Family & Caregiver */}
              <TouchableOpacity 
                style={[styles.sosCard, styles.familyCard]}
                onPress={() => handleTriggerSOS('family', '+919876543210')}
                activeOpacity={0.85}
              >
                <View style={styles.sosIconContainer}>
                  <Text style={styles.sosIcon}>👨‍👩‍👦</Text>
                </View>
                <View style={styles.sosCardText}>
                  <Text style={styles.sosCardTitle}>Call Family & Caregiver (परिवार)</Text>
                  <Text style={styles.sosCardDesc}>Direct call to Anjali & emergency family</Text>
                </View>
                <View style={styles.callBadge}>
                  <Text style={styles.callBadgeText}>CALL</Text>
                </View>
              </TouchableOpacity>

              {/* Universal Alert All */}
              <TouchableOpacity 
                style={[styles.sosCard, styles.universalCard]}
                onPress={() => handleTriggerSOS('general')}
                activeOpacity={0.85}
              >
                <View style={styles.sosIconContainer}>
                  <Text style={styles.sosIcon}>🚨</Text>
                </View>
                <View style={styles.sosCardText}>
                  <Text style={styles.sosCardTitle}>General SOS (सबको अलर्ट भेजें)</Text>
                  <Text style={styles.sosCardDesc}>Alerts all linked caregivers immediately</Text>
                </View>
                <View style={[styles.callBadge, { backgroundColor: '#7f1d1d' }]}>
                  <Text style={styles.callBadgeText}>ALERT</Text>
                </View>
              </TouchableOpacity>
            </View>

            <TouchableOpacity 
              style={styles.cancelBtn}
              onPress={() => router.back()}
            >
              <Text style={styles.cancelBtnText}>Back to Safety (वापस जाएं)</Text>
            </TouchableOpacity>
          </ScrollView>
        );
      
      case 'SENDING':
        return (
          <View style={styles.centerContainer}>
            <Text style={styles.title} allowFontScaling={true}>
              Calling for help...
            </Text>
            <Text style={styles.subtitle} allowFontScaling={true}>
              Contacting emergency services and notifying your family...
            </Text>
            <ActivityIndicator size="large" color="#ffffff" style={{ marginTop: 40 }} />
          </View>
        );

      case 'SUCCESS':
        return (
          <View style={styles.centerContainer}>
            <Text style={styles.title} allowFontScaling={true}>
              🚨 Help is on the way!
            </Text>
            <Text style={styles.subtitle} allowFontScaling={true}>
              We have dispatched your {selectedType.toUpperCase()} emergency request and alerted your caregiver and family.
            </Text>
            <View style={styles.buttonContainer}>
              <BigButton 
                title="Back to Home" 
                onPress={() => router.replace('/(elder)/home')} 
                variant="secondary"
              />
              <BigButton 
                title="I am Safe (Cancel Alert)" 
                onPress={handleCancelSOS} 
                variant="secondary"
              />
            </View>
          </View>
        );

      case 'ERROR':
        return (
          <View style={styles.centerContainer}>
            <Text style={styles.title} allowFontScaling={true}>
              {errorMsg}
            </Text>
            <View style={styles.buttonContainer}>
              <BigButton 
                title="Call 112 (Police Directly)" 
                onPress={() => Linking.openURL('tel:112')}
                style={styles.confirmButton}
              />
              <BigButton 
                title="Call 108 (Doctor Directly)" 
                onPress={() => Linking.openURL('tel:108')}
                style={styles.confirmButton}
              />
              <BigButton 
                title="Back" 
                onPress={() => setSosState('OPTIONS')} 
                variant="secondary"
              />
            </View>
          </View>
        );
    }
  };

  return (
    <View style={styles.container}>
      {renderContent()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#991b1b',
  },
  scrollContent: {
    padding: theme.spacing.lg,
    paddingTop: theme.spacing.xxl + 10,
    paddingBottom: theme.spacing.xxl,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.xl,
  },
  title: {
    fontSize: 30,
    fontWeight: 'bold',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    fontSize: 16,
    color: '#fef2f2',
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
    lineHeight: 22,
  },
  sosCardContainer: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  sosCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderRadius: theme.roundness * 1.5,
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  policeCard: {
    borderLeftWidth: 8,
    borderLeftColor: '#1d4ed8',
  },
  doctorCard: {
    borderLeftWidth: 8,
    borderLeftColor: '#059669',
  },
  familyCard: {
    borderLeftWidth: 8,
    borderLeftColor: '#d97706',
  },
  universalCard: {
    borderLeftWidth: 8,
    borderLeftColor: '#dc2626',
    backgroundColor: '#fee2e2',
  },
  sosIconContainer: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.md,
  },
  sosIcon: {
    fontSize: 28,
  },
  sosCardText: {
    flex: 1,
  },
  sosCardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#0f172a',
    marginBottom: 2,
  },
  sosCardDesc: {
    fontSize: 13,
    color: '#475569',
  },
  callBadge: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginLeft: 8,
  },
  callBadgeText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  cancelBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1.5,
    borderColor: '#ffffff',
    paddingVertical: 16,
    borderRadius: theme.roundness,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  buttonContainer: {
    gap: theme.spacing.lg,
    marginTop: theme.spacing.xl,
  },
  confirmButton: {
    backgroundColor: '#ffffff',
    minHeight: 70,
  }
});
