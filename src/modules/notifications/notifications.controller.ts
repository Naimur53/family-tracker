import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List my notifications, newest first' })
  async findMine(
    @CurrentUser('id') userId: string,
    @Query() query: QueryNotificationsDto,
  ) {
    const { meta, data } = await this.notificationsService.findMine(
      userId,
      query,
    );
    return { message: 'Notifications retrieved successfully', meta, data };
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Number of unread notifications' })
  async countUnread(@CurrentUser('id') userId: string) {
    return {
      message: 'Unread count retrieved successfully',
      data: { count: await this.notificationsService.countUnread(userId) },
    };
  }

  // Declared before ":id/read" is irrelevant here, but keeping the literal
  // route first stays consistent with the rest of the codebase.
  @Patch('read-all')
  @ApiOperation({ summary: 'Mark every notification as read' })
  async markAllRead(@CurrentUser('id') userId: string) {
    return {
      message: 'All notifications marked as read',
      data: await this.notificationsService.markAllRead(userId),
    };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one notification as read' })
  async markRead(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      message: 'Notification marked as read',
      data: await this.notificationsService.markRead(userId, id),
    };
  }
}
