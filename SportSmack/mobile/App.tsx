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
type Tab = 'Home' | 'Sports' | 'Social' | 'Fantasy' | 'Profile';

const API_BASE_URL = 'https://sportsmack-api-staging-production.up.railway.app';

const TAB_CONTENT: Record<Exclude<Tab, 'Home'>, {
  eyebrow: string;
  title: string;
  description: string;
  features: string[];
}> = {
  Sports: {
    eyebrow: 'SPORTS CENTER',
    title: 'Your teams. Your scores.',
    description: 'The native sports experience will bring together followed teams, live scores, schedules, news, and team pages.',
    features: ['Followed teams and schedules', 'Live scores and game details', 'Sports news and team feeds']
  },
  Social: {
    eyebrow: 'COMMUNITY',
    title: 'The conversation lives here.',
    description: 'Keep up with friends, share posts, and join existing Game Hubs. Game Hub chat remains in scope; new arcade gameplay does not.',
    features: ['Friends and social feed', 'Posts, comments, reactions, and media', 'Game Hubs and realtime chat']
  },
  Fantasy: {
    eyebrow: 'FANTASY & BRACKETS',
    title: 'Compete with your people.',
    description: 'Manage your existing fantasy leagues and bracket challenges from the same SportSmack account.',
    features: ['Fantasy leagues, drafts, and rosters', 'League activity and scoring', 'Bracket challenges and picks']
  },
  Profile: {
    eyebrow: 'YOUR ACCOUNT',
    title: 'One account across devices.',
    description: 'Profile, privacy, settings, notifications, and account controls will use the existing SportSmack backend.',
    features: ['Profile and followed teams', 'Notification and privacy settings', 'Account and session controls']
  }
};

export default function App() {
  const [health, setHealth] = useState<HealthState>('checking');
  const [detail, setDetail] = useState('Checking the staging API…');
  const [activeTab, setActiveTab] = useState<Tab>('Home');

  const checkHealth = useCallback(async () => {
    setHealth('checking');
    setDetail('Checking the staging API…');
    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error(`Health endpoint returned HTTP ${response.status}`);
      const payload = await response.json();
      setHealth('healthy');
      setDetail(`API reachable · ${payload.status || 'OK'}`);
    } catch (error) {
      setHealth('unavailable');
      setDetail(error instanceof Error ? error.message : 'Unable to reach the API');
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const renderHome = () => (
    <>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>SPORTSMACK</Text>
        <Text style={styles.heroTitle}>Your sports world, together.</Text>
        <Text style={styles.heroBody}>One place for your teams, friends, fantasy leagues, and game-day conversations.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardEyebrow}>STAGING CONNECTION</Text>
        <View style={styles.statusRow}>
          {health === 'checking' ? <ActivityIndicator color="#8fb8ff" /> : <View style={[styles.statusDot, health === 'healthy' ? styles.statusGood : styles.statusBad]} />}
          <View style={styles.statusCopy}>
            <Text style={styles.statusTitle}>{health === 'healthy' ? 'Staging API connected' : health === 'checking' ? 'Connecting' : 'API unavailable'}</Text>
            <Text style={styles.statusDetail}>{detail}</Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" onPress={() => void checkHealth()} style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}>
          <Text style={styles.secondaryButtonText}>Check connection</Text>
        </Pressable>
      </View>
      <Text style={styles.sectionTitle}>Your SportSmack</Text>
      {(['Sports', 'Social', 'Fantasy', 'Profile'] as const).map((tab) => (
        <Pressable key={tab} accessibilityRole="button" onPress={() => setActiveTab(tab)} style={({ pressed }) => [styles.featureCard, pressed && styles.featureCardPressed]}>
          <View style={styles.featureCopy}>
            <Text style={styles.featureTitle}>{tab === 'Sports' ? 'Scores & teams' : tab === 'Social' ? 'Friends & Game Hubs' : tab === 'Fantasy' ? 'Fantasy & brackets' : 'Profile & settings'}</Text>
            <Text style={styles.featureBody}>{TAB_CONTENT[tab].description}</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
    </>
  );

  const renderFeature = (tab: Exclude<Tab, 'Home'>) => {
    const content = TAB_CONTENT[tab];
    return (
      <View style={styles.featureScreen}>
        <Text style={styles.cardEyebrow}>{content.eyebrow}</Text>
        <Text style={styles.screenTitle}>{content.title}</Text>
        <Text style={styles.screenBody}>{content.description}</Text>
        <View style={styles.card}>
          <Text style={styles.cardEyebrow}>FEATURES IN THE APP PLAN</Text>
          {content.features.map((feature) => (
            <View key={feature} style={styles.listRow}>
              <View style={styles.listDot} />
              <Text style={styles.listText}>{feature}</Text>
            </View>
          ))}
        </View>
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Native foundation build</Text>
          <Text style={styles.noticeBody}>These screens are navigation and product scaffolding. Sign-in, live account data, and feature actions will be connected after the secure native-session design is implemented and tested.</Text>
        </View>
      </View>
    );
  };

  const tabs: Tab[] = ['Home', 'Sports', 'Social', 'Fantasy', 'Profile'];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.app}>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.topBar}>
            <View style={styles.brandMark}><Text style={styles.brandMarkText}>S</Text></View>
            <View>
              <Text style={styles.wordmark}>SPORTSMACK</Text>
              <Text style={styles.topBarCaption}>STAGING BUILD</Text>
            </View>
          </View>
          {activeTab === 'Home' ? renderHome() : renderFeature(activeTab)}
          <Text style={styles.footer}>Development build · No advertising or behavioral tracking</Text>
        </ScrollView>
        <View style={styles.tabBar}>
          {tabs.map((tab) => (
            <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: activeTab === tab }} onPress={() => setActiveTab(tab)} style={styles.tabButton}>
              <View style={[styles.tabIndicator, activeTab === tab && styles.tabIndicatorActive]} />
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{tab}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#080d18' },
  app: { flex: 1 },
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
  statusRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0b1423', borderRadius: 12, padding: 13, marginTop: 13, minHeight: 62 },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 3 },
  statusGood: { backgroundColor: '#34d399' },
  statusBad: { backgroundColor: '#fb7185' },
  statusCopy: { marginLeft: 12, flex: 1 },
  statusTitle: { color: '#fff', fontSize: 13, fontWeight: '700' },
  statusDetail: { color: '#8fa2bf', fontSize: 11, marginTop: 4 },
  secondaryButton: { borderColor: '#3a5278', borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 12, marginTop: 12 },
  secondaryButtonText: { color: '#d7e5ff', fontWeight: '700', fontSize: 13 },
  buttonPressed: { opacity: 0.7 },
  sectionTitle: { color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 10 },
  featureCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#111b2d', borderColor: '#24344f', borderWidth: 1, borderRadius: 15, padding: 15, marginBottom: 10 },
  featureCardPressed: { opacity: 0.75 },
  featureCopy: { flex: 1 },
  featureTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  featureBody: { color: '#9eafc8', fontSize: 12, lineHeight: 18, marginTop: 5 },
  chevron: { color: '#8fb8ff', fontSize: 26, marginLeft: 10 },
  featureScreen: { flex: 1, paddingTop: 8 },
  screenTitle: { color: '#fff', fontSize: 28, lineHeight: 34, fontWeight: '900', marginTop: 10 },
  screenBody: { color: '#b5c2d8', fontSize: 15, lineHeight: 23, marginTop: 10, marginBottom: 20 },
  listRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
  listDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#60a5fa', marginRight: 11 },
  listText: { color: '#e2eaf6', fontSize: 14, flex: 1 },
  notice: { padding: 16, borderRadius: 14, backgroundColor: '#17243a', borderWidth: 1, borderColor: '#304766' },
  noticeTitle: { color: '#d7e5ff', fontSize: 13, fontWeight: '800' },
  noticeBody: { color: '#9eafc8', fontSize: 12, lineHeight: 18, marginTop: 6 },
  footer: { color: '#71829d', textAlign: 'center', fontSize: 11, lineHeight: 17, marginTop: 24, marginBottom: 10 },
  tabBar: { flexDirection: 'row', backgroundColor: '#0c1422', borderTopWidth: 1, borderTopColor: '#24344f', paddingTop: 8, paddingBottom: 8 },
  tabButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  tabIndicator: { width: 18, height: 3, borderRadius: 2, backgroundColor: 'transparent', marginBottom: 6 },
  tabIndicatorActive: { backgroundColor: '#60a5fa' },
  tabText: { color: '#71829d', fontSize: 10, fontWeight: '700' },
  tabTextActive: { color: '#fff' }
});
