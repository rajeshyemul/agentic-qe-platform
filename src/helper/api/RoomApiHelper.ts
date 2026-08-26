import { APIRequestContext, request } from '@playwright/test';
import { ConfigManager } from '@config/ConfigManager';
import { Logger } from '@helper/logger/Logger';

export type ApiRoomPayload = {
  roomName: string;
  type: string;
  accessible: boolean;
  roomPrice: number;
  features?: string[];
  description?: string;
  image?: string;
};

export class RoomApiHelper {
  private static createdRoomIds: number[] = [];
  private static token: string | null = null;

  /**
   * Obtain an authentication token/cookie from the REST API.
   */
  public static async authenticate(requestContext?: APIRequestContext): Promise<string> {
    if (this.token) {
      return this.token;
    }

    const apiContext = requestContext ?? (await request.newContext({ baseURL: ConfigManager.getUiBaseUrl() }));
    const authEndpoints = ['/auth/login', '/admin/login', '/room/auth/login'];

    for (const endpoint of authEndpoints) {
      try {
        const response = await apiContext.post(endpoint, {
          data: {
            username: ConfigManager.getUsername(),
            password: ConfigManager.getPassword(),
          },
        });

        if (response.ok()) {
          const headers = response.headers();
          const setCookie = headers['set-cookie'] || '';
          const match = setCookie.match(/token=([^;]+)/);

          if (match) {
            this.token = match[1];
          } else {
            const body = await response.json().catch(() => ({}));
            this.token = body.token || null;
          }

          if (this.token) {
            Logger.info(`[API] Successfully authenticated as admin via ${endpoint}`);
            return this.token;
          }
        }
      } catch (error) {
        Logger.debug(`[API] Auth attempt failed for ${endpoint}: ${error}`);
      }
    }

    return this.token || '';
  }

  /**
   * Track a created room ID for subsequent test cleanup.
   */
  public static trackRoomId(roomId: number): void {
    if (!this.createdRoomIds.includes(roomId)) {
      this.createdRoomIds.push(roomId);
      Logger.info(`[API] Tracked room ID ${roomId} for teardown cleanup`);
    }
  }

  /**
   * Clean up all tracked test rooms via API DELETE requests.
   */
  public static async cleanupTrackedRooms(requestContext?: APIRequestContext): Promise<void> {
    if (this.createdRoomIds.length === 0) {
      return;
    }

    const token = await this.authenticate(requestContext);
    const apiContext = requestContext ?? (await request.newContext({ baseURL: ConfigManager.getUiBaseUrl() }));

    Logger.info(`[API] Starting teardown cleanup for ${this.createdRoomIds.length} tracked test rooms...`);

    for (const roomId of [...this.createdRoomIds]) {
      try {
        const response = await apiContext.delete(`/room/${roomId}`, {
          headers: {
            Cookie: `token=${token}`,
          },
        });

        if (response.ok() || response.status() === 404 || response.status() === 202) {
          Logger.info(`[API] Successfully deleted test room ID ${roomId}`);
          this.createdRoomIds = this.createdRoomIds.filter((id) => id !== roomId);
        } else {
          Logger.warn(`[API] Failed to delete test room ID ${roomId} (Status: ${response.status()})`);
        }
      } catch (error) {
        Logger.warn(`[API] Error deleting test room ID ${roomId}: ${error}`);
      }
    }
  }

  /**
   * Delete test rooms matching a specific prefix (e.g. AGENTTEST-)
   */
  public static async cleanupRoomsByPrefix(prefix: string = 'AGENTTEST-', requestContext?: APIRequestContext): Promise<void> {
    const token = await this.authenticate(requestContext);
    const apiContext = requestContext ?? (await request.newContext({ baseURL: ConfigManager.getUiBaseUrl() }));

    try {
      const response = await apiContext.get('/room/');
      if (!response.ok()) {
        Logger.warn(`[API] Could not fetch room list for cleanup (Status: ${response.status()})`);
        return;
      }

      const data = await response.json();
      const rooms: Array<{ roomid: number; roomName: string }> = data.rooms || [];
      const testRooms = rooms.filter((r) => r.roomName && r.roomName.startsWith(prefix));

      Logger.info(`[API] Found ${testRooms.length} test rooms matching prefix "${prefix}" to delete`);

      for (const room of testRooms) {
        await apiContext.delete(`/room/${room.roomid}`, {
          headers: {
            Cookie: `token=${token}`,
          },
        });
        Logger.info(`[API] Deleted prefix test room ${room.roomName} (ID: ${room.roomid})`);
      }
    } catch (error) {
      Logger.warn(`[API] Error during prefix cleanup: ${error}`);
    }
  }
}
