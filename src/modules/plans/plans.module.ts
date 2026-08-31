import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { PlansController } from './plans.controller';
import { PlansSchedulerService } from './plans.scheduler';
import { PlansService } from './plans.service';

@Module({
  imports: [ConnectionsModule],
  controllers: [PlansController],
  providers: [PlansService, PlansSchedulerService],
  exports: [PlansService],
})
export class PlansModule {}
