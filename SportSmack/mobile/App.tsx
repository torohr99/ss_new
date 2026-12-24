import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View
} from 'react-native';
import { API_BASE_URL, getCurrentSessionId, listDeviceSessions, restoreSession, revokeDeviceSession, signIn, signOut } from './src/api';
import type { CurrentUser, DeviceSession } from './src/api';

type AuthState = 'restoring' | 'signedOut' | 'signedIn';

export default function App() {
  const [authState, setAuthState] = useState<AuthState>('restoring');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [sessions, setSessions] = useState<DeviceSession[]>([]);

  useEffect(() => {
    let active = true;
    restoreSession().then(async current => {
      const activeSessions = await listDeviceSessions();
      if (active) { setUser(current); setSessions(activeSessions); setAuthState('signedIn'); }
    }).catch(() => { if (active) setAuthState('signedOut'); });
    return () => { active = false; };
  }, []);

  const handleSignIn = async () => {
    if (!email.trim() || !password) { setMessage('Enter your email and password.'); return; }
    setBusy(true); setMessage('');
    try {
      const current = await signIn(email, password);
      setUser(current); setPassword(''); setSessions(await listDeviceSessions()); setAuthState('signedIn');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to sign in.');
    } finally { setBusy(false); }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try { await signOut(); setUser(null); setSessions([]); setAuthState('signedOut'); }
    finally { setBusy(false); }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusy(true);
    try {
      const isCurrentDevice = sessionId === getCurrentSessionId();
      await revokeDeviceSession(sessionId);
      if (isCurrentDevice) {
        setUser(null); setSessions([]); setAuthState('signedOut');
      } else {
        setSessions(await listDeviceSessions());
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to revoke device session.');
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <View style={styles.brandMark}><Text style={styles.brandMarkText}>S</Text></View>
            <View><Text style={styles.wordmark}>SPORTSMACK</Text><Text style={styles.topBarCaption}>NATIVE STAGING BUILD</Text></View>
          </View>
          <View style={styles.hero}>
            <Text style={styles.heroEyebrow}>YOUR SPORTS WORLD</Text>
            <Text style={styles.heroTitle}>Your sports world, together.</Text>
            <Text style={styles.heroBody}>One place for your teams, friends, fantasy leagues, and game-day conversations.</Text>
          </View>
          {authState === 'restoring' ? (
            <View style={styles.card}><ActivityIndicator color="#8fb8ff" /><Text style={styles.statusDetail}>Restoring your secure session…</Text></View>
          ) : authState === 'signedOut' ? (
            <View style={styles.card}>
              <Text style={styles.cardEyebrow}>SIGN IN</Text><Text style={styles.cardTitle}>Welcome back</Text>
              <TextInput accessibilityLabel="Email address" autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="Email address" placeholderTextColor="#71829d" value={email} onChangeText={setEmail} style={styles.input} />
              <TextInput accessibilityLabel="Password" autoCapitalize="none" autoComplete="current-password" secureTextEntry placeholder="Password" placeholderTextColor="#71829d" value={password} onChangeText={setPassword} onSubmitEditing={() => void handleSignIn()} style={styles.input} />
              {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleSignIn()} style={[styles.primaryButton, busy && styles.disabled]}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign in securely</Text>}
              </Pressable>
              <Text style={styles.helper}>Use your existing verified SportSmack account. New account registration remains on the website for now.</Text>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardEyebrow}>SIGNED IN</Text><Text style={styles.cardTitle}>Welcome, {user?.username}</Text>
              <Text style={styles.statusDetail}>{user?.email}</Text>
              <Text style={styles.helper}>Your session uses a 10-minute access token and a rotating refresh token stored only in iOS Keychain / Android Keystore-backed SecureStore.</Text>
              <Text style={styles.sessionsTitle}>Active devices</Text>
              {sessions.map(session => (
                <View key={session.id} style={styles.sessionRow}>
                  <View style={styles.sessionCopy}>
                    <Text style={styles.sessionName}>{session.deviceName}{session.id === getCurrentSessionId() ? ' · This device' : ''}</Text>
                    <Text style={styles.sessionMeta}>Last active {new Date(session.lastUsedAt).toLocaleString()}</Text>
                  </View>
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleRevokeSession(session.id)} style={styles.revokeButton}>
                    <Text style={styles.revokeText}>Revoke</Text>
                  </Pressable>
                </View>
              ))}
              {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleSignOut()} style={[styles.secondaryButton, busy && styles.disabled]}><Text style={styles.secondaryButtonText}>Sign out of this device</Text></Pressable>
            </View>
          )}
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Staging API</Text><Text style={styles.noticeBody}>{API_BASE_URL}</Text>
            <Text style={styles.noticeBody}>Website HttpOnly cookie authentication remains unchanged. Native refresh credentials are never stored in AsyncStorage or ordinary local storage.</Text>
          </View>
          <Text style={styles.footer}>Development build · No advertising or behavioral tracking</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#080d18' }, app: { flex: 1 },
  container: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 26 },
  brandMark: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2563eb' },
  brandMarkText: { color: '#fff', fontSize: 27, fontWeight: '900' },
  wordmark: { color: '#fff', fontSize: 16, fontWeight: '900', letterSpacing: 2 },
  topBarCaption: { color: '#8fb8ff', fontSize: 9, fontWeight: '800', letterSpacing: 1.6, marginTop: 3 },
  hero: { paddingVertical: 22, paddingHorizontal: 20, borderRadius: 20, backgroundColor: '#13213a', borderWidth: 1, borderColor: '#263d62', marginBottom: 18 },
  heroEyebrow: { color: '#8fb8ff', fontSize: 11, fontWeight: '800', letterSpacing: 1.8 },
  heroTitle: { color: '#fff', fontSize: 30, fontWeight: '900', lineHeight: 36, marginTop: 10 },
  heroBody: { color: '#b5c2d8', fontSize: 14, lineHeight: 21, marginTop: 10 },
  card: { backgroundColor: '#111b2d', borderColor: '#24344f', borderWidth: 1, borderRadius: 18, padding: 17, marginBottom: 20 },
  cardEyebrow: { color: '#8fb8ff', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  cardTitle: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 8, marginBottom: 12 },
  input: { backgroundColor: '#0b1423', borderColor: '#344967', borderWidth: 1, borderRadius: 10, color: '#fff', paddingHorizontal: 13, paddingVertical: 13, marginTop: 10, fontSize: 15 },
  primaryButton: { backgroundColor: '#2563eb', borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, marginTop: 14, minHeight: 48 },
  primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  sessionsTitle: { color: '#d7e5ff', fontSize: 14, fontWeight: '800', marginTop: 18, marginBottom: 6 },
  sessionRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#24344f', paddingVertical: 10 },
  sessionCopy: { flex: 1 },
  sessionName: { color: '#fff', fontSize: 12, fontWeight: '700' },
  sessionMeta: { color: '#8fa2bf', fontSize: 10, marginTop: 3 },
  revokeButton: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: '#7f3346' },
  revokeText: { color: '#fda4af', fontSize: 11, fontWeight: '700' },
  secondaryButton: { borderColor: '#3a5278', borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 12, marginTop: 15 },
  secondaryButtonText: { color: '#d7e5ff', fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.55 }, error: { color: '#fda4af', fontSize: 12, marginTop: 10 },
  helper: { color: '#9eafc8', fontSize: 12, lineHeight: 18, marginTop: 14 },
  statusDetail: { color: '#9eafc8', fontSize: 12, lineHeight: 18, marginTop: 8 },
  notice: { padding: 16, borderRadius: 14, backgroundColor: '#17243a', borderWidth: 1, borderColor: '#304766' },
  noticeTitle: { color: '#d7e5ff', fontSize: 13, fontWeight: '800' },
  noticeBody: { color: '#9eafc8', fontSize: 11, lineHeight: 17, marginTop: 6 },
  footer: { color: '#71829d', textAlign: 'center', fontSize: 11, lineHeight: 17, marginTop: 24, marginBottom: 10 }
});
