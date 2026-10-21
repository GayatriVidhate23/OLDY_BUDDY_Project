import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }} initialRouteName="language">
      <Stack.Screen name="language" />
      <Stack.Screen name="login" />
    </Stack>
  );
}
