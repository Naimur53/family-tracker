import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';

export class RecordLocationDto {
  @ApiProperty({ example: 23.780636 })
  @IsLatitude()
  lat: number;

  @ApiProperty({ example: 90.419325 })
  @IsLongitude()
  lng: number;

  @ApiPropertyOptional({ description: 'Accuracy radius in metres' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  accuracy?: number;

  @ApiPropertyOptional({ description: 'Metres per second' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  speed?: number;

  @ApiPropertyOptional({ description: 'Degrees from north' })
  @IsOptional()
  @IsNumber()
  heading?: number;

  @ApiPropertyOptional({
    description: 'When the fix was taken. Defaults to now, for offline replay.',
  })
  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}
