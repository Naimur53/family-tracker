import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class RespondConnectionDto {
  @ApiProperty({ example: true, description: 'true accepts, false rejects' })
  @IsBoolean()
  accept: boolean;
}
