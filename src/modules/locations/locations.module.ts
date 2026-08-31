import { Module } from '@nestjs/common';
import { PlansModule } from '../plans/plans.module';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

@Module({
  imports: [PlansModule],
  controllers: [LocationsController],
  providers: [LocationsService],
})
export class LocationsModule {}
