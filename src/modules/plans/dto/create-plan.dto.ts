import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsDateString,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreatePlanDto {
  @ApiProperty({ example: 'Morning commute to office' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({ example: 'Taking the metro today' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiProperty({ example: 'Gulshan 1, Dhaka' })
  @IsString()
  @MaxLength(255)
  destinationAddress: string;

  @ApiProperty({ example: 23.780636 })
  @IsLatitude()
  destinationLat: number;

  @ApiProperty({ example: 90.419325 })
  @IsLongitude()
  destinationLng: number;

  @ApiProperty({ example: '2026-09-01T08:30:00.000Z' })
  @IsDateString()
  startTime: string;

  @ApiProperty({ example: '2026-09-01T09:15:00.000Z' })
  @IsDateString()
  expectedArrivalTime: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'People who will see your location. Must be connections.',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  watcherIds?: string[];
}
