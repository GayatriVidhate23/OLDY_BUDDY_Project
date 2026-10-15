import { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../theme';
import { BigButton } from '../../components/BigButton';
import { fetchApi } from '../../services/api';

type SOSState = 'CONFIRM' | 'SENDING' | 'SUCCESS' | 'ERROR';

export default function SOSScreen() {
  const router = useRouter();
  
  const [sosState, setSosState] = useState<SOSState>('CONFIRM');
  const [errorMsg, setErrorMsg] = useState('');
  const [alertId, setAlertId] = useState<number | null>(null);

  const handleConfirm = async () => {
    setSosState('SENDING');
    setErrorMsg('');
    try {
      const resp = await fetchApi('/v1/sos', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (resp?.alert_id) {
        setAlertId(resp.alert_id);
      }
      setSosState('SUCCESS');
    } catch (e: any) {
      setSosState('ERROR');
      setErrorMsg(e.message || 'I could not connect. Please try again, or message your family.');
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
      case 'CONFIRM':
        return (
          <>
            <Text style={styles.title} allowFontScaling={true}>
              Do you need help right now?
            </Text>
            <View style={styles.buttonContainer}>
              <BigButton 
                title="YES, I Need Help" 
                onPress={handleConfirm}
                style={styles.confirmButton}
                textStyle={{ fontSize: 32 }}
              />
              <BigButton 
                title="Cancel" 
                onPress={() => router.back()} 
                variant="secondary"
              />
            </View>
          </>
        );
      
      case 'SENDING':
        return (
          <>
            <Text style={styles.title} allowFontScaling={true}>
              Calling for help...
            </Text>
            <ActivityIndicator size="large" color={theme.colors.background} style={{ marginTop: 40 }} />
          </>
        );

      case 'SUCCESS':
        return (
          <>
            <Text style={styles.title} allowFontScaling={true}>
              Help is on the way!
            </Text>
            <Text style={styles.subtitle} allowFontScaling={true}>
              We have alerted your caregiver and family. Please stay calm.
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
          </>
        );

      case 'ERROR':
        return (
          <>
            <Text style={styles.title} allowFontScaling={true}>
              {errorMsg}
            </Text>
            <View style={styles.buttonContainer}>
              <BigButton 
                title="Try Again" 
                onPress={handleConfirm}
                style={styles.confirmButton}
              />
              <BigButton 
                title="Send Family Message" 
                onPress={() => router.replace('/(elder)/messages' as any)}
                variant="secondary"
              />
              <BigButton 
                title="Back" 
                onPress={() => router.back()} 
                variant="secondary"
              />
            </View>
          </>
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
    backgroundColor: theme.colors.error,
    justifyContent: 'center',
    padding: theme.spacing.xl,
  },
  title: {
    ...theme.typography.h1,
    color: theme.colors.background,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.background,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
    lineHeight: 24,
  },
  buttonContainer: {
    gap: theme.spacing.lg,
    marginTop: theme.spacing.xl,
  },
  confirmButton: {
    backgroundColor: '#990000',
    minHeight: 110,
  }
});
