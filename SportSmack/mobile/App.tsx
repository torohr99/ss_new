import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';

type HealthState = 'checking' | 'healthy' | 'unavailable';

// This initial development shell is hard-pinned to staging. Do not point it at production.
const API_BASE_URL =
  'https://sportsmack-api-staging-production.up.railway.app';

export default function App() {
  const [health, setHealth] = useState<HealthState>('checking');
  const [detail, setDetail] = useState('Checking the staging API…');

  const checkHealth = useCallback(async () => {
    setHealth('checking');
    setDetail('Checking the staging API…');

    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`Health endpoint returned HTTP ${response.status}`);
      }

      const payload = await response.json();
      setHealth('healthy');
      setDetail(`API reachable · ${payload.status || 'OK'}`);
    } catch (error) {
      setHealth('unavailable');
      setDetail(
        error instanceof Error ? error.message : 'Unable to reach the API'
      );
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>S</Text>
        </View>
        <Text style={styles.wordmark}>SPORTSMACK</Text>
        <Text style={styles.tagline}>Your sports world, together.</Text>

        <View style={styles.card}>
          <Text style={styles.cardEyebrow}>MOBILE FOUNDATION</Text>
          <Text style={styles.cardTitle}>One SportSmack. Every screen.</Text>
          <Text style={styles.body}>
            The native app will share the website’s accounts, social network,
            sports data, fantasy leagues, brackets, and Game Hubs.
          </Text>
          <View style={styles.statusRow}>
            {health === 'checking' ? (
              <ActivityIndicator color="#8fb8ff" />
            ) : (
              <View
                style={[
                  styles.statusDot,
                  health === 'healthy' ? styles.statusGood : styles.statusBad
                ]}
              />
            )}
            <View style={styles.statusCopy}>
              <Text style={styles.statusTitle}>
                {health === 'healthy'
                  ? 'Staging API connected'
                  : health === 'checking'
                    ? 'Connecting'
                    : 'API unavailable'}
              </Text>
              <Text style={styles.statusDetail}>{detail}</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => void checkHealth()}
            style={({ pressed }) => [
              styles.button,
              pressed && styles.buttonPressed
            ]}
          >
            <Text style={styles.buttonText}>Check connection</Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>
          Early development build · No advertising or behavioral tracking
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#080d18' },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48
  },
  brandMark: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563eb',
    marginBottom: 14
  },
  brandMarkText: { color: '#fff', fontSize: 38, fontWeight: '900' },
  wordmark: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
    textAlign: 'center'
  },
  tagline: {
    color: '#9caecb',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 36
  },
  card: {
    backgroundColor: '#111b2d',
    borderColor: '#24344f',
    borderWidth: 1,
    borderRadius: 22,
    padding: 22
  },
  cardEyebrow: {
    color: '#8fb8ff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.8
  },
  cardTitle: {
    color: '#fff',
    fontSize: 25,
    fontWeight: '800',
    lineHeight: 31,
    marginTop: 12
  },
  body: {
    color: '#b5c2d8',
    fontSize: 15,
    lineHeight: 23,
    marginTop: 12
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0b1423',
    borderRadius: 14,
    padding: 14,
    marginTop: 24,
    minHeight: 66
  },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 3 },
  statusGood: { backgroundColor: '#34d399' },
  statusBad: { backgroundColor: '#fb7185' },
  statusCopy: { marginLeft: 12, flex: 1 },
  statusTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  statusDetail: { color: '#8fa2bf', fontSize: 12, marginTop: 4 },
  button: {
    backgroundColor: '#2563eb',
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 15,
    marginTop: 16
  },
  buttonPressed: { opacity: 0.75 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  footer: {
    color: '#71829d',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 28
  }
});
