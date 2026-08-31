import { PartialType, OmitType } from '@nestjs/swagger';
import { CreatePlanDto } from './create-plan.dto';

/** Watchers are managed through their own endpoints, not this one. */
export class UpdatePlanDto extends PartialType(
  OmitType(CreatePlanDto, ['watcherIds'] as const),
) {}
