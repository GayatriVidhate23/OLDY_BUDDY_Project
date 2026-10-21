import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { theme } from '../theme';
import { useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from '../store/auth';

export default function Index() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [langChecked, setLangChecked] = useState(false);

  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      router.replace('/(auth)/language');
    } else if (user.role === 'ELDER') {
      router.replace('/(elder)/home');
    } else if (user.role === 'CAREGIVER') {
      router.replace('/(caregiver)/home');
    }
  }, [isLoading, user]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background }}>
      <ActivityIndicator size="large" color={theme.colors.primary} />
    </View>
  );
}
