import { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, ActivityIndicator, TouchableOpacity, Modal, Alert, ScrollView } from 'react-native';
import { theme } from '../../theme';
import { useAuth } from '../../store/auth';
import { fetchApi, getApiUrl, setCustomApiUrl } from '../../services/api';
import { useRouter, useLocalSearchParams } from 'expo-router';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();

  const [activeTab, setActiveTab] = useState<'CAREGIVER' | 'ELDER_CODE'>(
    params?.tab === 'ELDER_CODE' ? 'ELDER_CODE' : 'CAREGIVER'
  );
  const [pairingCode, setPairingCode] = useState('');
  const [email, setEmail] = useState('anjali@example.com');
  const [password, setPassword] = useState('pass');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Google Sign-In modal state
  const [googleModalVisible, setGoogleModalVisible] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('anjali@example.com');
  const [googleNameInput, setGoogleNameInput] = useState('Anjali Sharma');

  useEffect(() => {
    if (params?.tab === 'ELDER_CODE') {
      setActiveTab('ELDER_CODE');
    } else if (params?.tab === 'CAREGIVER') {
      setActiveTab('CAREGIVER');
    }
  }, [params?.tab]);

  // Server settings modal state
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState('');
  const [activeServerUrl, setActiveServerUrl] = useState('');

  useEffect(() => {
    loadServerUrl();
  }, []);

  const loadServerUrl = async () => {
    const url = await getApiUrl();
    setActiveServerUrl(url);
    setServerUrlInput(url);
  };

  const handleSaveServerUrl = async () => {
    try {
      await setCustomApiUrl(serverUrlInput.trim());
      await loadServerUrl();
      setServerModalVisible(false);
      Alert.alert('Saved', 'Server address updated successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save server URL');
    }
  };

  const handleResetServerUrl = async () => {
    await setCustomApiUrl(null);
    await loadServerUrl();
    setServerModalVisible(false);
    Alert.alert('Reset', 'Server address restored to default.');
  };

  const handleElderLogin = async () => {
    setErrorMsg('');
    if (pairingCode.length !== 6) {
      setErrorMsg('Pairing code must be 6 digits.');
      return;
    }
    setLoading(true);
    try {
      const data = await fetchApi('/v1/auth/pair', {
        method: 'POST',
        body: JSON.stringify({ code: pairingCode }),
      });
      await signIn(data.access_token, data.refresh_token);
      router.replace('/(elder)/home');
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not connect pairing code. Check server connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleCaregiverLogin = async () => {
    setErrorMsg('');
    if (!email || !password) {
      setErrorMsg('Please enter email and password.');
      return;
    }
    setLoading(true);
    try {
      const formData = new URLSearchParams();
      formData.append('username', email);
      formData.append('password', password);

      const data = await fetchApi('/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      });
      await signIn(data.access_token, data.refresh_token);
      router.replace('/(caregiver)/home');
    } catch (e: any) {
      setErrorMsg(e.message || 'Login failed. Please check credentials or server connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignInSubmit = async () => {
    setErrorMsg('');
    const cleanEmail = googleEmailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Please enter a valid Google email address.');
      return;
    }
    setGoogleModalVisible(false);
    setLoading(true);
    try {
      const data = await fetchApi('/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          email: cleanEmail,
          full_name: googleNameInput.trim() || undefined,
        }),
      });
      await signIn(data.access_token, data.refresh_token);
      router.replace('/(caregiver)/home');
    } catch (e: any) {
      setErrorMsg(e.message || 'Google Sign-In failed. Check server connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      {/* Top Brand Banner */}
      <View style={styles.header}>
        <View style={styles.badgeRow}>
          <View style={styles.pillBadge}>
            <Text style={styles.pillWave}>📶</Text>
            <Text style={styles.pillText}>Oldy Buddy</Text>
          </View>
        </View>
        <Text style={styles.headerTitle}>Family Caregiver Portal</Text>
        <Text style={styles.headerSub}>परिवार / केयरगिवर लॉगिन</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tabBtn, activeTab === 'CAREGIVER' && styles.tabBtnActive]}
          onPress={() => { setActiveTab('CAREGIVER'); setErrorMsg(''); }}
        >
          <Text style={[styles.tabBtnText, activeTab === 'CAREGIVER' && styles.tabBtnTextActive]}>
            Caregiver Login
          </Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tabBtn, activeTab === 'ELDER_CODE' && styles.tabBtnActive]}
          onPress={() => { setActiveTab('ELDER_CODE'); setErrorMsg(''); }}
        >
          <Text style={[styles.tabBtnText, activeTab === 'ELDER_CODE' && styles.tabBtnTextActive]}>
            Pairing Code
          </Text>
        </TouchableOpacity>
      </View>

      {/* Error message */}
      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {/* Caregiver Form */}
      {activeTab === 'CAREGIVER' && (
        <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>Email Address</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. anjali@example.com"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!loading}
          />

          <Text style={styles.fieldLabel}>Password</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. pass"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            editable={!loading}
          />

          {loading ? (
            <ActivityIndicator size="large" color={theme.colors.primary} style={styles.loader} />
          ) : (
            <>
              <TouchableOpacity 
                style={styles.primaryBtn} 
                onPress={handleCaregiverLogin}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Sign In as Caregiver</Text>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <TouchableOpacity
                style={styles.googleBtn}
                onPress={() => setGoogleModalVisible(true)}
                activeOpacity={0.85}
              >
                <Text style={styles.googleG}>G</Text>
                <Text style={styles.googleBtnText}>Sign in with Google</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.demoFillBtn}
                onPress={() => { setEmail('anjali@example.com'); setPassword('pass'); }}
              >
                <Text style={styles.demoFillText}>Fill Demo Credentials (Anjali / pass)</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      {/* Pairing Code Form */}
      {activeTab === 'ELDER_CODE' && (
        <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>Enter 6-Digit Pairing Code</Text>
          <Text style={styles.helperText}>Generated from your family member's caregiver app</Text>
          <TextInput
            style={styles.codeInput}
            placeholder="000000"
            value={pairingCode}
            onChangeText={setPairingCode}
            keyboardType="number-pad"
            maxLength={6}
            editable={!loading}
          />

          {loading ? (
            <ActivityIndicator size="large" color={theme.colors.primary} style={styles.loader} />
          ) : (
            <TouchableOpacity 
              style={styles.primaryBtn} 
              onPress={handleElderLogin}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryBtnText}>Connect Elder Device</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Return to Language Selection */}
      <TouchableOpacity 
        style={styles.backLinkBtn} 
        onPress={() => router.replace('/(auth)/language')}
      >
        <Text style={styles.backLinkText}>← Back to Language Selection</Text>
      </TouchableOpacity>

      {/* Server Config Footer */}
      <View style={styles.serverFooter}>
        <Text style={styles.serverText} numberOfLines={1}>
          Server: {activeServerUrl}
        </Text>
        <TouchableOpacity onPress={() => setServerModalVisible(true)} style={styles.serverButton}>
          <Text style={styles.serverButtonText}>Change Server</Text>
        </TouchableOpacity>
      </View>

      {/* Modal for changing Server URL */}
      <Modal visible={serverModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Configure Backend Server</Text>
            <Text style={styles.modalSubtitle}>
              Enter your live Cloudflare Tunnel URL or your PC's IP address (e.g., http://192.168.1.17:8000).
            </Text>
            <TextInput
              style={styles.modalInput}
              value={serverUrlInput}
              onChangeText={setServerUrlInput}
              placeholder="https://... or http://192.168.1.x:8000"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSave]} onPress={handleSaveServerUrl}>
                <Text style={styles.modalBtnText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnReset]} onPress={handleResetServerUrl}>
                <Text style={styles.modalBtnText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setServerModalVisible(false)}>
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal for Google Sign-In */}
      <Modal visible={googleModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Sign in with Google</Text>
            <Text style={styles.modalSubtitle}>
              Continue to Oldy Buddy Caregiver Portal using your Google account.
            </Text>
            <Text style={styles.fieldLabel}>Google Email</Text>
            <TextInput
              style={styles.modalInput}
              value={googleEmailInput}
              onChangeText={setGoogleEmailInput}
              placeholder="name@gmail.com"
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
            />
            <Text style={styles.fieldLabel}>Full Name (Optional)</Text>
            <TextInput
              style={styles.modalInput}
              value={googleNameInput}
              onChangeText={setGoogleNameInput}
              placeholder="Your Name"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSave]} onPress={handleGoogleSignInSubmit}>
                <Text style={styles.modalBtnText}>Continue</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setGoogleModalVisible(false)}>
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#FBF9F5',
  },
  container: {
    padding: 24,
    paddingTop: 54,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  badgeRow: {
    marginBottom: 12,
  },
  pillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    gap: 6,
  },
  pillWave: {
    fontSize: 12,
    color: '#FFFFFF',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0D4744',
    textAlign: 'center',
    marginBottom: 4,
  },
  headerSub: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 20,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  tabBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  tabBtnTextActive: {
    color: '#0D4744',
    fontWeight: '700',
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F87171',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '500',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    marginBottom: 24,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  helperText: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: '#0F172A',
    marginBottom: 16,
  },
  codeInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 2,
    borderColor: '#0D4744',
    borderRadius: 16,
    padding: 16,
    fontSize: 28,
    fontWeight: '800',
    color: '#0D4744',
    textAlign: 'center',
    letterSpacing: 10,
    marginBottom: 20,
  },
  primaryBtn: {
    backgroundColor: '#0D4744',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    paddingVertical: 13,
    borderRadius: 14,
    gap: 10,
  },
  googleG: {
    fontSize: 18,
    fontWeight: '800',
    color: '#4285F4',
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  demoFillBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  demoFillText: {
    color: '#F97316',
    fontSize: 13,
    fontWeight: '600',
  },
  backLinkBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 16,
  },
  backLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0D4744',
  },
  loader: {
    marginVertical: 20,
  },
  serverFooter: {
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    alignItems: 'center',
  },
  serverText: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 6,
    textAlign: 'center',
  },
  serverButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
  },
  serverButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0D4744',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 16,
    lineHeight: 18,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    marginBottom: 16,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  modalBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  modalBtnSave: {
    backgroundColor: '#0D4744',
  },
  modalBtnReset: {
    backgroundColor: '#64748B',
  },
  modalBtnCancel: {
    backgroundColor: 'transparent',
  },
  modalBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  modalBtnCancelText: {
    color: '#64748B',
    fontWeight: '600',
    fontSize: 14,
  },
});
