import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { QueryTrailDto } from './dto/query-trail.dto';
import { RecordLocationDto } from './dto/record-location.dto';
import { LocationsService } from './locations.service';

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  // The strict global limit (20/min) is meant for auth-shaped endpoints and
  // would reject a normal ping cadence. Skipping it leaves the dedicated
  // "location" throttler, sized by LOCATION_PING_LIMIT.
  @SkipThrottle({ default: true })
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Report my current position' })
  async recordLocation(
    @CurrentUser('id') userId: string,
    @Body() dto: RecordLocationDto,
  ) {
    const { location, broadcastPlanIds } =
      await this.locationsService.recordLocation(userId, dto);

    return {
      message: broadcastPlanIds.length
        ? 'Location recorded and shared'
        : 'Location recorded',
      data: { location, sharedWithPlans: broadcastPlanIds },
    };
  }

  @Get('me')
  @ApiOperation({ summary: 'My last reported position' })
  async getMyLocation(@CurrentUser('id') userId: string) {
    return {
      message: 'Location retrieved successfully',
      data: await this.locationsService.getMyLocation(userId),
    };
  }

  @Get('plans/:planId/current')
  @ApiOperation({ summary: "Where a plan's owner is now (live plans only)" })
  async getCurrentForPlan(
    @CurrentUser('id') userId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
  ) {
    return {
      message: 'Location retrieved successfully',
      data: await this.locationsService.getCurrentForPlan(planId, userId),
    };
  }

  @Get('plans/:planId/trail')
  @ApiOperation({ summary: 'The route travelled during a plan' })
  async getTrailForPlan(
    @CurrentUser('id') userId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Query() query: QueryTrailDto,
  ) {
    return {
      message: 'Trail retrieved successfully',
      data: await this.locationsService.getTrailForPlan(planId, userId, query),
    };
  }
}
