import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ example: 'Str0ngPass!' })
  @IsString()
  @MinLength(1)
  oldPassword: string;

  @ApiProperty({ example: 'NewStr0ngPass!', minLength: 6 })
  @IsString()
  @MinLength(6)
  @MaxLength(72)
  newPassword: string;
}
