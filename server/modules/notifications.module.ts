import { NativePushController } from "./native-push.controller.js";
import { Module } from "@nestjs/common";
import { AnnouncementsController } from "./announcements.controller.js";
import { NotificationsController } from "./notifications.controller.js";
@Module({ controllers: [NotificationsController, NativePushController, AnnouncementsController] })
export class NotificationsModule {}
