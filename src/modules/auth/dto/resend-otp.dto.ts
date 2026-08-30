import { ApiProperty } from '@nestjs/swagger';
import { OtpType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum } from 'class-validator';

export class ResendOtpDto {
  @ApiProperty({ example: 'naim@example.com' })
  @IsEmail()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email: string;

  @ApiProperty({ enum: OtpType, example: OtpType.signup })
  @IsEnum(OtpType)
  type: OtpType;
}
