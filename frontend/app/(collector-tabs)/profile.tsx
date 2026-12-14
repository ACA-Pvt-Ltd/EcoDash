import React, { useState, useEffect, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import ProfilePhoto from '@/components/ProfilePhoto';
import { useTranslation } from '@/context/LanguageContext';
import { useLanguagePicker, useCurrentLanguageName } from '@/components/LanguageSwitcher';
import api from '@/services/api';
import { ENDPOINTS, COLORS } from '@/constants/config';
import PerformanceBadge from '@/components/PerformanceBadge';
import FocusAwareStatusBar from '@/components/FocusAwareStatusBar';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const { t } = useTranslation();
  const openLanguagePicker = useLanguagePicker();
  const languageName = useCurrentLanguageName();
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchLeaderboard();
  }, []);

  // The saved sign-in data doesn't include every total (e.g. cash earned), and
  // points change after drop-offs, so load the full account each time Profile opens
  useFocusEffect(
    useCallback(() => {
      refreshUser();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const fetchLeaderboard = async () => {
    try {
      console.log('📊 Fetching leaderboard...');
      const response: any = await api.get(ENDPOINTS.LEADERBOARD);
      console.log('📥 Leaderboard response:', response);
      if (response.success && response.data) {
        console.log('✅ Leaderboard data count:', response.data.length);
        console.log('📋 First user:', response.data[0]);
        setLeaderboard(response.data);
      }
    } catch (error) {
      console.error('❌ Error fetching leaderboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: () => {
          logout();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const getUserRank = () => {
    const index = leaderboard.findIndex((u) => u._id === user?._id);
    return index >= 0 ? index + 1 : null;
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <FocusAwareStatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
        <View style={styles.backButtonContainer}>
          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => router.push('/(collector-tabs)/' as any)}
          >
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.backButtonTitle}>Profile</Text>
        </View>
        <View style={styles.loadingContent}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      </SafeAreaView>
    );
  }

  const userRank = getUserRank();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <FocusAwareStatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
      <View style={styles.backButtonContainer}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => router.push('/(collector-tabs)/' as any)}
        >
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.backButtonTitle}>Profile</Text>
      </View>
      <ScrollView style={styles.container}>
        <View style={styles.header}>
        <ProfilePhoto style={{ marginBottom: 15 }} />
        <Text style={styles.userName}>{user?.name}</Text>
        <Text style={styles.userEmail}>{user?.email}</Text>
        {(user as any)?.averageRating > 0 && (
          <View style={styles.ratingRow}>
            {[1,2,3,4,5].map(s => (
              <Text key={s} style={[styles.star, s <= Math.round((user as any).averageRating) && styles.starActive]}>★</Text>
            ))}
            <Text style={styles.ratingText}>
              {((user as any).averageRating as number).toFixed(1)} ({(user as any).ratingCount || 0} ratings)
            </Text>
          </View>
        )}
        {userRank && (
          <View style={styles.rankBadge}>
            <Text style={styles.rankText}>Rank #{userRank}</Text>
          </View>
        )}
      </View>

      <View style={styles.statsCard}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{user?.totalWasteCollected || 0} kg</Text>
          <Text style={styles.statLabel}>Waste Collected</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{user?.totalTransactions || 0}</Text>
          <Text style={styles.statLabel}>Collections</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{user?.acceptedWasteTypes?.length || 0}</Text>
          <Text style={styles.statLabel}>Waste Types</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('profile.myPerformance')}</Text>
        <View style={styles.performanceCard}>
          <View style={styles.performanceHeader}>
            <PerformanceBadge performance={user?.performance} />
            <Text style={styles.performanceCaption}>
              Separate from your star rating — this reflects your activity.
            </Text>
          </View>

          <View style={styles.performanceRow}>
            <Text style={styles.performanceLabel}>Collections (last 30 days)</Text>
            <Text style={styles.performanceValue}>
              {user?.performance?.collectionsLast30Days ?? 0}
            </Text>
          </View>
          <View style={styles.performanceRow}>
            <Text style={styles.performanceLabel}>Pickups completed</Text>
            <Text style={styles.performanceValue}>
              {user?.performance?.completionRate != null
                ? `${user.performance.completionRate}%`
                : '—'}
            </Text>
          </View>
          <View style={styles.performanceRow}>
            <Text style={styles.performanceLabel}>Average response time</Text>
            <Text style={styles.performanceValue}>
              {user?.performance?.avgResponseHours != null
                ? `${user.performance.avgResponseHours} hrs`
                : '—'}
            </Text>
          </View>
          <View style={[styles.performanceRow, styles.performanceRowLast]}>
            <Text style={styles.performanceLabel}>Total waste collected</Text>
            <Text style={styles.performanceValue}>{user?.totalWasteCollected || 0} kg</Text>
          </View>
        </View>
      </View>

      {user?.badges && user.badges.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('profile.badgesEarned')}</Text>
          <View style={styles.badgesContainer}>
            {user.badges.map((badge: any, index: number) => (
              <View key={index} style={styles.badgeCard}>
                <Text style={styles.badgeIcon}>🏆</Text>
                <Text style={styles.badgeName}>{badge.name || 'Badge'}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('profile.leaderboard')}</Text>
        <View style={styles.leaderboardCard}>
          {leaderboard && leaderboard.length > 0 ? (
            leaderboard.slice(0, 10).map((leader, index) => {
              const isCurrentUser = leader._id === user?._id;
              return (
                <View
                  key={leader._id || `leader-${index}`}
                  style={[
                    styles.leaderboardItem,
                    isCurrentUser && styles.leaderboardItemHighlight,
                  ]}
                >
                  <View style={styles.leaderboardRank}>
                    {index < 3 ? (
                      <Text style={styles.medalIcon}>
                        {index === 0 ? '🥇' : index === 1 ? '🥈' : '🥉'}
                      </Text>
                    ) : (
                      <Text style={styles.rankNumber}>{index + 1}</Text>
                    )}
                  </View>
                  <View style={styles.leaderboardInfo}>
                    <Text
                      style={[
                        styles.leaderboardName,
                        isCurrentUser && styles.leaderboardNameHighlight,
                      ]}
                    >
                      {leader.name} {isCurrentUser && '(You)'}
                    </Text>
                    <Text style={styles.leaderboardWaste}>
                      {leader.totalWasteDisposed || 0} kg recycled
                    </Text>
                  </View>
                  <Text style={styles.leaderboardPoints}>{leader.points || 0} pts</Text>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>No leaderboard data yet</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('profile.account')}</Text>
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/edit-profile' as any)}>
          <Text style={styles.menuIcon}>👤</Text>
          <Text style={styles.menuText}>{t('profile.editProfile')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/change-password' as any)}>
          <Text style={styles.menuIcon}>🔒</Text>
          <Text style={styles.menuText}>{t('profile.changePassword')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuIcon}>🔔</Text>
          <Text style={styles.menuText}>{t('profile.notifications')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuIcon}>📊</Text>
          <Text style={styles.menuText}>{t('profile.myStatistics')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push({ pathname: '/guide', params: { replay: '1' } } as any)}
        >
          <Text style={styles.menuIcon}>📘</Text>
          <Text style={styles.menuText}>{t('profile.appGuide')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={openLanguagePicker}>
          <Text style={styles.menuIcon}>🌐</Text>
          <Text style={styles.menuText}>{t('profile.language')}</Text>
          <Text style={[styles.menuArrow, { fontSize: 14 }]}>{languageName} ›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push('/help' as any)}
        >
          <Text style={styles.menuIcon}>❓</Text>
          <Text style={styles.menuText}>{t('profile.helpSupport')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuIcon}>ℹ️</Text>
          <Text style={styles.menuText}>{t('profile.about')}</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
        <Text style={styles.logoutButtonText}>{t('profile.logout')}</Text>
      </TouchableOpacity>

      <View style={styles.footer}>
        <Text style={styles.footerText}>EcoDash v1.0.0</Text>
      </View>
    </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.primary,
  },
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  loadingContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backButtonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: COLORS.primary,
  },
  backButton: {
    padding: 8,
  },
  backButtonTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 10,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 60,
    paddingBottom: 30,
    alignItems: 'center',
  },
  userName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 5,
  },
  userEmail: {
    fontSize: 14,
    color: '#FFFFFF',
    opacity: 0.9,
    marginBottom: 10,
  },
  rankBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 15,
    paddingVertical: 6,
    borderRadius: 15,
  },
  rankText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    marginTop: 6,
    marginBottom: 2,
  },
  star: { fontSize: 18, color: 'rgba(255,255,255,0.4)' },
  starActive: { color: '#F39C12' },
  ratingText: { fontSize: 13, color: 'rgba(255,255,255,0.9)', marginLeft: 6 },
  statsCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    margin: 20,
    marginTop: -20,
    padding: 20,
    borderRadius: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.dark,
    marginBottom: 5,
  },
  statLabel: {
    fontSize: 12,
    color: COLORS.gray,
    textAlign: 'center',
  },
  statDivider: {
    width: 1,
    backgroundColor: '#E0E0E0',
    marginHorizontal: 10,
  },
  section: {
    marginHorizontal: 20,
    marginBottom: 25,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.dark,
    marginBottom: 15,
  },
  performanceCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 18,
  },
  performanceHeader: {
    marginBottom: 12,
  },
  performanceCaption: {
    fontSize: 12,
    color: COLORS.gray,
    marginTop: 8,
    lineHeight: 17,
  },
  performanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  performanceRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  performanceLabel: {
    fontSize: 14,
    color: COLORS.gray,
    flex: 1,
  },
  performanceValue: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.dark,
  },
  badgesContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  badgeCard: {
    backgroundColor: '#FFFFFF',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
    width: '31%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  badgeIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  badgeName: {
    fontSize: 11,
    color: COLORS.dark,
    textAlign: 'center',
  },
  leaderboardCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    padding: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  leaderboardItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  leaderboardItemHighlight: {
    backgroundColor: '#E8F5E9',
    marginHorizontal: -15,
    paddingHorizontal: 15,
    borderRadius: 8,
  },
  leaderboardRank: {
    width: 40,
    alignItems: 'center',
  },
  medalIcon: {
    fontSize: 24,
  },
  rankNumber: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.gray,
  },
  leaderboardInfo: {
    flex: 1,
    marginLeft: 10,
  },
  leaderboardName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.dark,
    marginBottom: 2,
  },
  leaderboardNameHighlight: {
    color: COLORS.primary,
    fontWeight: 'bold',
  },
  leaderboardWaste: {
    fontSize: 12,
    color: COLORS.gray,
  },
  leaderboardPoints: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  emptyState: {
    padding: 30,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.gray,
    textAlign: 'center',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 18,
    borderRadius: 12,
    marginBottom: 10,
  },
  menuIcon: {
    fontSize: 20,
    marginRight: 15,
  },
  menuText: {
    flex: 1,
    fontSize: 16,
    color: COLORS.dark,
  },
  menuArrow: {
    fontSize: 24,
    color: COLORS.gray,
  },
  logoutButton: {
    backgroundColor: '#FF5252',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 18,
    borderRadius: 12,
    alignItems: 'center',
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  footerText: {
    fontSize: 12,
    color: COLORS.gray,
  },
});
