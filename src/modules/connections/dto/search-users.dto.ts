import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class SearchUsersDto extends PaginationDto {
  @ApiProperty({ description: 'Name or email fragment, case-insensitive' })
  @IsString()
  @MinLength(2)
  searchTerm: string;
}
