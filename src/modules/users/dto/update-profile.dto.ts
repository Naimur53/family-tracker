import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Fields a user may change about themselves. Role, email, isBlocked and
 * isDeleted are absent on purpose — with `forbidNonWhitelisted` on the global
 * ValidationPipe, sending them is a 400 rather than a silent no-op.
 */
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Naimur Rahman' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/avatar.png' })
  @IsOptional()
  @IsUrl()
  profileImgUrl?: string;

  @ApiPropertyOptional({ example: '12 Green Road, Dhaka' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @ApiPropertyOptional({ example: '1996-04-21' })
  @IsOptional()
  @IsDateString()
  dob?: string;
}
