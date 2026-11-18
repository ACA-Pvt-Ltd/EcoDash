import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useTranslation } from '@/context/LanguageContext';

/**
 * Collectors and vendors who signed up in the app start unverified: they can
 * browse, but recording collections, buying and selling are blocked by the
 * server until an EcoDash admin verifies them in the portal.
 */
export default function PendingApprovalBanner() {
  const { user, refreshUser } = useAuth();
  const { t } = useTranslation();
  const pending = (user?.role === 'collector' || user?.role === 'vendor') && user?.isVerified === false;

  // The saved profile may be from before an admin approved the account. Checked
  // once per visit: refreshUser isn't memoised, so it can't drive the effect.
  const checkedRef = useRef(false);
  useEffect(() => {
    if (!pending || checkedRef.current) return;
    checkedRef.current = true;
    refreshUser().catch(() => {});
  }, [pending, refreshUser]);

  if (!pending) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Ionicons name="time-outline" size={20} color="#92400E" />
      <View style={styles.text}>
        <Text style={styles.title}>{t('pendingApproval.title')}</Text>
        <Text style={styles.body}>{t('pendingApproval.body')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  text: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700', color: '#92400E', marginBottom: 2 },
  body: { fontSize: 13, color: '#92400E', lineHeight: 18 },
});
