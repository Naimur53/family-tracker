export interface JwtConfig {
  accessSecret: string;
  accessExpiresIn: string;
  refreshSecret: string;
  refreshExpiresIn: string;
}

export interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
}

export interface OtpConfig {
  expiresMinutes: number;
  maxAttempts: number;
}

export interface ThrottleConfig {
  ttl: number;
  limit: number;
}

export interface PushConfig {
  enabled: boolean;
  appId: string;
  apiKey: string;
}

export interface LocationConfig {
  /** Pings allowed per minute per user. */
  pingLimit: number;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  adminEmail: string | null;
  bcryptSaltRounds: number;
  jwt: JwtConfig;
  mail: MailConfig;
  otp: OtpConfig;
  throttle: ThrottleConfig;
  push: PushConfig;
  location: LocationConfig;
}

const required = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

const toNumber = (key: string, fallback: number): number => {
  const raw = process.env[key];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(
      `Environment variable ${key} must be a number, got "${raw}"`,
    );
  }
  return parsed;
};

const toBoolean = (key: string, fallback: boolean): boolean => {
  const raw = process.env[key];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  return raw === 'true' || raw === '1';
};

export const configuration = (): AppConfig => ({
  port: toNumber('PORT', 5001),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: required('DATABASE_URL'),
  adminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase() || null,
  bcryptSaltRounds: toNumber('BCRYPT_SALT_ROUNDS', 12),
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '1d',
    refreshSecret: required('JWT_REFRESH_SECRET'),
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '365d',
  },
  mail: {
    host: process.env.MAIL_HOST ?? 'smtp.gmail.com',
    port: toNumber('MAIL_PORT', 465),
    secure: toBoolean('MAIL_SECURE', true),
    user: process.env.MAIL_USER ?? '',
    pass: process.env.MAIL_PASS ?? '',
    fromName: process.env.MAIL_FROM_NAME ?? 'Family Tracker',
  },
  otp: {
    expiresMinutes: toNumber('OTP_EXPIRES_MINUTES', 5),
    maxAttempts: toNumber('OTP_MAX_ATTEMPTS', 5),
  },
  throttle: {
    ttl: toNumber('THROTTLE_TTL', 60000),
    limit: toNumber('THROTTLE_LIMIT', 20),
  },
  push: {
    enabled: toBoolean('ONESIGNAL_ENABLED', false),
    appId: process.env.ONESIGNAL_APP_ID ?? '',
    apiKey: process.env.ONESIGNAL_API_KEY ?? '',
  },
  location: {
    pingLimit: toNumber('LOCATION_PING_LIMIT', 120),
  },
});
