import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../store/auth';
import { ElderHeader } from '../../components/ElderHeader';
import { ElderBottomNav } from '../../components/ElderBottomNav';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const displayName = user?.full_name ? `${user.full_name.split(' ')[0]} ji` : 'Sharma ji';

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

        <Text style={styles.pageTitle}>Elder Profile</Text>
        <Text style={styles.pageSubtitle}>
          Companion session active for {displayName}.
        </Text>

        <View style={styles.infoCard}>
          <View style={styles.avatarWrap}>
            <Text style={styles.avatarEmoji}>👴</Text>
          </View>
          
          <Text style={styles.userName}>{user?.full_name && !user.full_name.toLowerCase().includes('sunita') ? user.full_name : "Ma'am"}</Text>
          <Text style={styles.userRole}>Elder Companion Account</Text>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.label}>Account Email:</Text>
            <Text style={styles.val}>{user?.email || 'sunita@oldybuddy.com'}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.label}>Language:</Text>
            <Text style={styles.val}>Hindi / English</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.label}>Family Caregiver:</Text>
            <Text style={styles.val}>Priya (Daughter)</Text>
          </View>
        </View>

        <TouchableOpacity 
          style={styles.langBtn}
          onPress={() => router.replace('/(auth)/language')}
          activeOpacity={0.85}
        >
          <Text style={styles.langBtnText}>🌐 Change Language / भाषा बदला</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.signOutBtn}
          onPress={async () => {
            await signOut();
            router.replace('/(auth)/language');
          }}
          activeOpacity={0.85}
        >
          <Text style={styles.signOutText}>Sign Out / बाहेर पडा</Text>
        </TouchableOpacity>
      </ScrollView>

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
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    marginBottom: 20,
  },
  avatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F5F2EA',
    borderWidth: 2,
    borderColor: '#E8E3D9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarEmoji: {
    fontSize: 38,
  },
  userName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  userRole: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 16,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    width: '100%',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingVertical: 8,
  },
  label: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  val: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '700',
  },
  langBtn: {
    backgroundColor: '#0D4744',
    paddingVertical: 15,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  langBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  signOutBtn: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingVertical: 15,
    borderRadius: 16,
    alignItems: 'center',
  },
  signOutText: {
    color: '#B91C1C',
    fontSize: 16,
    fontWeight: '700',
  },
});
