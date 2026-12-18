import { Platform } from 'react-native';

const DEV_API_URL = Platform.select({
  android: 'http://10.0.2.2:3000',
  ios: 'http://localhost:3000',
  default: 'http://localhost:3000',
});

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ?? DEV_API_URL;

// Local print service (print-bridge/) on the PC the receipt printer is
// plugged into. Android emulator reaches the host PC through 10.0.2.2.
const DEV_PRINT_URL = Platform.select({
  android: 'http://10.0.2.2:17777',
  default: 'http://localhost:17777',
});

export const PRINT_BRIDGE_URL =
  process.env.EXPO_PUBLIC_PRINT_URL ?? DEV_PRINT_URL;

// Characters per line: 32 for 58mm paper, 48 for 80mm paper.
export const RECEIPT_WIDTH =
  Number(process.env.EXPO_PUBLIC_RECEIPT_WIDTH) || 48;

export const STORAGE_KEYS = {
  authToken: 'auth.token',
  authUser: 'auth.user',
  authModules: 'auth.modules',
  settings: 'settings',
} as const;

// Password pre-filled for new users and set by an owner's "Reset password".
// Must match DEFAULT_USER_PASSWORD in api/src/controllers/userController.ts.
export const DEFAULT_USER_PASSWORD = 'changeme123';
