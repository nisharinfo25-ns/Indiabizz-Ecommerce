import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const androidPackage =
    process.env.EXPO_PUBLIC_ANDROID_PACKAGE || 'com.codeandconstruct.indiabizz.seller';

  return {
    ...config,
    name: 'INDIABIZZ Seller',
    slug: 'indiabizz-seller',
    scheme: 'indiabizz-seller',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'dark',
    newArchEnabled: true,
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#080808',
    },
    android: {
      package: androidPackage,
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#080808',
      },
      permissions: ['android.permission.CAMERA'],
      blockedPermissions: [
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.RECORD_AUDIO',
        'android.permission.READ_CONTACTS',
      ],
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      [
        'expo-image-picker',
        {
          photosPermission: 'Allow INDIABIZZ Seller to select product and receipt images.',
          cameraPermission: 'Allow INDIABIZZ Seller to capture courier receipt and product photos.',
        },
      ],
      [
        'expo-splash-screen',
        {
          backgroundColor: '#080808',
          image: './assets/splash.png',
          imageWidth: 260,
        },
      ],
    ],
    extra: {
      developer: 'Code & Construct',
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || '',
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
      apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL || 'https://seller.indiabizz.in',
      fcmEnabled: process.env.EXPO_PUBLIC_FCM_ENABLED === 'true',
      eas: {
        projectId: process.env.EXPO_EAS_PROJECT_ID || '',
      },
    },
  };
};
