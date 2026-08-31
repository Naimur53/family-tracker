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
import { AddWatchersDto } from './dto/add-watchers.dto';
import { CreatePlanDto } from './dto/create-plan.dto';
import { QueryPlansDto } from './dto/query-plans.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { PlansService } from './plans.service';

@ApiTags('Plans')
@ApiBearerAuth()
@Controller('plans')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Post()
  @ApiOperation({ summary: 'Create a trip and pick who can follow it' })
  async create(@CurrentUser('id') userId: string, @Body() dto: CreatePlanDto) {
    return {
      message: 'Plan created successfully',
      data: await this.plansService.create(userId, dto),
    };
  }

  @Get()
  @ApiOperation({ summary: 'My own plans' })
  async findMine(
    @CurrentUser('id') userId: string,
    @Query() query: QueryPlansDto,
  ) {
    const { meta, data } = await this.plansService.findMine(userId, query);
    return { message: 'Plans retrieved successfully', meta, data };
  }

  // Literal route before ":id" so "watching" is never parsed as a UUID.
  @Get('watching')
  @ApiOperation({ summary: 'Plans other people shared with me' })
  async findWatching(
    @CurrentUser('id') userId: string,
    @Query() query: QueryPlansDto,
  ) {
    const { meta, data } = await this.plansService.findWatching(userId, query);
    return { message: 'Plans retrieved successfully', meta, data };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one plan (owner or watcher)' })
  async findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      message: 'Plan retrieved successfully',
      data: await this.plansService.findByIdForViewer(id, userId),
    };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a plan that has not started yet' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    return {
      message: 'Plan updated successfully',
      data: await this.plansService.update(userId, id, dto),
    };
  }

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start the trip and begin sharing location' })
  async start(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      message: 'Plan started',
      data: await this.plansService.start(userId, id),
    };
  }

  @Post(':id/arrive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark yourself arrived, which ends the plan' })
  async arrive(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      message: 'Arrival recorded, plan ended',
      data: await this.plansService.markArrived(userId, id),
    };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel the plan' })
  async cancel(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      message: 'Plan cancelled',
      data: await this.plansService.cancel(userId, id),
    };
  }

  @Post(':id/watchers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Share the plan with more connections' })
  async addWatchers(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddWatchersDto,
  ) {
    return {
      message: 'Watchers added successfully',
      data: await this.plansService.addWatchers(userId, id, dto),
    };
  }

  @Delete(':id/watchers/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stop sharing this plan with someone' })
  async removeWatcher(
    @CurrentUser('id') ownerId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) watcherId: string,
  ) {
    await this.plansService.removeWatcher(ownerId, id, watcherId);
    return { message: 'Watcher removed', data: null };
  }
}
