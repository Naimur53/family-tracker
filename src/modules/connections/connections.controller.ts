import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ConnectionsService } from './connections.service';
import { CreateConnectionRequestDto } from './dto/create-connection-request.dto';
import { RespondConnectionDto } from './dto/respond-connection.dto';
import { SearchUsersDto } from './dto/search-users.dto';

@ApiTags('Connections')
@ApiBearerAuth()
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Get('search')
  @ApiOperation({
    summary: 'Find people to connect with, by name or email',
  })
  async searchUsers(
    @CurrentUser('id') userId: string,
    @Query() query: SearchUsersDto,
  ) {
    const { meta, data } = await this.connectionsService.searchUsers(
      userId,
      query,
    );
    return { message: 'Users retrieved successfully', meta, data };
  }

  @Post('requests')
  @ApiOperation({ summary: 'Send a connection request' })
  async sendRequest(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateConnectionRequestDto,
  ) {
    return {
      message: 'Connection request sent',
      data: await this.connectionsService.sendRequest(userId, dto),
    };
  }

  @Get('requests/incoming')
  @ApiOperation({ summary: 'Pending requests sent to me' })
  async incoming(@CurrentUser('id') userId: string) {
    return {
      message: 'Incoming requests retrieved successfully',
      data: await this.connectionsService.listRequests(userId, 'incoming'),
    };
  }

  @Get('requests/outgoing')
  @ApiOperation({ summary: 'Pending requests I sent' })
  async outgoing(@CurrentUser('id') userId: string) {
    return {
      message: 'Outgoing requests retrieved successfully',
      data: await this.connectionsService.listRequests(userId, 'outgoing'),
    };
  }

  @Patch('requests/:id/respond')
  @ApiOperation({ summary: 'Accept or reject a request (recipient only)' })
  async respond(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondConnectionDto,
  ) {
    return {
      message: dto.accept ? 'Connection accepted' : 'Connection rejected',
      data: await this.connectionsService.respond(userId, id, dto),
    };
  }

  @Delete('requests/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a request I sent' })
  async cancelRequest(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.connectionsService.cancelRequest(userId, id);
    return { message: 'Connection request cancelled', data: null };
  }

  @Get()
  @ApiOperation({ summary: 'My accepted connections' })
  async listAccepted(
    @CurrentUser('id') userId: string,
    @Query() query: PaginationDto,
  ) {
    const { meta, data } = await this.connectionsService.listAccepted(
      userId,
      query,
    );
    return { message: 'Connections retrieved successfully', meta, data };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a connection (either side)' })
  async remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.connectionsService.remove(userId, id);
    return { message: 'Connection removed', data: null };
  }
}
