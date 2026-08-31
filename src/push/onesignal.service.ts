import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PushConfig } from '../config/configuration';

const ONESIGNAL_ENDPOINT = 'https://api.onesignal.com/notifications';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class OneSignalService {
  private readonly logger = new Logger(OneSignalService.name);
  private readonly config: PushConfig;

  constructor(configService: ConfigService) {
    this.config = configService.getOrThrow<PushConfig>('push');
  }

  /**
   * Addresses people by external_id, which the mobile app sets by calling
   * OneSignal.login(user.id) — so there is no device-token table to keep.
   *
   * Never throws: push is best effort, and a dead provider must not fail the
   * request that triggered it.
   */
  async send(userIds: string[], payload: PushPayload): Promise<void> {
    if (!this.config.enabled || !userIds.length) {
      return;
    }

    if (!this.config.appId || !this.config.apiKey) {
      this.logger.warn('ONESIGNAL_ENABLED is true but credentials are missing');
      return;
    }

    try {
      const response = await fetch(ONESIGNAL_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Key ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          app_id: this.config.appId,
          target_channel: 'push',
          include_aliases: { external_id: userIds },
          headings: { en: payload.title },
          contents: { en: payload.body },
          data: payload.data ?? {},
        }),
      });

      if (!response.ok) {
        this.logger.error(
          `OneSignal responded ${response.status}: ${await response.text()}`,
        );
      }
    } catch (error) {
      this.logger.error(
        'OneSignal request failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
