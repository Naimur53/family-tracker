import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateConnectionRequestDto {
  @ApiProperty({ description: 'The user you want to connect with' })
  @IsUUID()
  addresseeId: string;
}
