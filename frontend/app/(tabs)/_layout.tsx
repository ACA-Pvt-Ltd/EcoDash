import { Tabs } from "expo-router";
import React from "react";
import { Platform, View, Text, StyleSheet } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { COLORS } from "@/constants/config";
import { useFirstRunGuide } from "@/hooks/useFirstRunGuide";
import { useTranslation } from "@/context/LanguageContext";
import { StatusBar } from "expo-status-bar";

// Custom Tab Button Component - Memoized for performance
const CustomTabButton = React.memo(({
  iconName,
  label,
  color,
  focused,
}: {
  iconName: keyof typeof MaterialIcons.glyphMap;
  label: string;
  color: string;
  focused: boolean;
}) => {
  return (
    <View style={styles.tabButton}>
      <View
        style={[styles.iconContainer, focused && styles.iconContainerActive]}
      >
        <MaterialIcons name={iconName} size={26} color={color} />
      </View>
      <Text
        style={[styles.tabLabel, { color }, focused && styles.tabLabelActive]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </Text>
    </View>
  );
});

CustomTabButton.displayName = 'CustomTabButton';

export default function TabLayout() {
  useFirstRunGuide(); // shows the onboarding guide once per account
  const { t } = useTranslation();

  return (
    <>
      <StatusBar style="light" backgroundColor={COLORS.primary} />
      <Tabs
      // Back returns to the screen you came from (e.g. chat -> offer details), not always Home
      backBehavior="history"
      screenOptions={{
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: "#9E9E9E",
        headerShown: false,
        lazy: true,
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopWidth: 0,
          elevation: 8,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.1,
          shadowRadius: 8,
          paddingBottom: Platform.OS === "ios" ? 20 : 10,
          paddingTop: 10,
          height: Platform.OS === "ios" ? 90 : 70,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
        },
        tabBarItemStyle: {
          paddingVertical: 5,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.user.home'),
          tabBarIcon: ({ color, focused }) => (
            <CustomTabButton
              iconName="home"
              label={t('tabs.user.home')}
              color={color}
              focused={focused}
            />
          ),
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: t('tabs.user.map'),
          tabBarIcon: ({ color, focused }) => (
            <CustomTabButton
              iconName="map"
              label={t('tabs.user.map')}
              color={color}
              focused={focused}
            />
          ),
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="rewards"
        options={{
          title: t('tabs.user.rewards'),
          tabBarIcon: ({ color, focused }) => (
            <CustomTabButton
              iconName="card-giftcard"
              label={t('tabs.user.rewards')}
              color={color}
              focused={focused}
            />
          ),
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="offers"
        options={{
          title: t('tabs.user.offers'),
          tabBarIcon: ({ color, focused }) => (
            <CustomTabButton
              iconName="local-offer"
              label={t('tabs.user.offers')}
              color={color}
              focused={focused}
            />
          ),
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.user.profile'),
          tabBarIcon: ({ color, focused }) => (
            <CustomTabButton
              iconName="person"
              label={t('tabs.user.profile')}
              color={color}
              focused={focused}
            />
          ),
          tabBarLabel: () => null,
        }}
      />

      {/* Hidden screens - not shown in tab bar */}
      <Tabs.Screen
        name="create-offer"
        options={{
          href: null, // This hides it from the tab bar
        }}
      />
      <Tabs.Screen
        name="offer-details"
        options={{
          href: null, // This hides it from the tab bar
        }}
      />
      <Tabs.Screen
        name="my-offers"
        options={{
          href: null, // This hides it from the tab bar
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          href: null, // This hides it from the tab bar
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          href: null, // This hides it from the tab bar
        }}
      />
    </Tabs>
    </>
  );
}

const styles = StyleSheet.create({
  tabButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    flex: 1,
    minWidth: 60,
  },
  iconContainer: {
    width: 50,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  iconContainerActive: {
    backgroundColor: "rgba(76, 175, 80, 0.1)",
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
    paddingHorizontal: 2,
  },
  tabLabelActive: {
    fontWeight: "700",
  },
});
