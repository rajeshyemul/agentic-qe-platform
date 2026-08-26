import { logger } from "@helper/logger/Logger";
import { RoomApiHelper } from "@helper/api/RoomApiHelper";

export default async function globalTeardown(): Promise<void> {
  logger.info("═══════════════════════════════════════════════════════════");
  logger.info("Global Teardown - Executing test data cleanup");
  logger.info("═══════════════════════════════════════════════════════════");

  try {
    await RoomApiHelper.cleanupTrackedRooms();
    await RoomApiHelper.cleanupRoomsByPrefix('AGENTTEST-');
  } catch (error) {
    logger.warn(`Global teardown cleanup encountered an error: ${error}`);
  }

  logger.info("Global Teardown - Framework run complete");
}
