import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/types/jwt-payload.type';
import { BlockUserDto } from './dto/block-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(UserRole.admin)
  @ApiOperation({ summary: 'List users with pagination and filters (admin)' })
  async getAllUsers(@Query() query: QueryUsersDto) {
    const { meta, data } = await this.usersService.getAllUsers(query);
    return { message: 'Users retrieved successfully', meta, data };
  }

  // Declared before ":id" so "me" is never parsed as a UUID.
  @Get('me')
  @ApiOperation({ summary: 'Get the signed-in user' })
  async getMyProfile(@CurrentUser('id') userId: string) {
    return {
      message: 'Profile retrieved successfully',
      data: await this.usersService.findById(userId),
    };
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update own name, photo, address or date of birth' })
  async updateMyProfile(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return {
      message: 'Profile updated successfully',
      data: await this.usersService.updateMyProfile(userId, dto),
    };
  }

  @Delete('me')
  @ApiOperation({ summary: 'Soft-delete own account and free up the email' })
  async deleteMyAccount(@CurrentUser('id') userId: string) {
    return {
      message: 'Account deleted successfully',
      data: await this.usersService.softDeleteMyAccount(userId),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a user by id (admin, or yourself)' })
  async getUserById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() requester: AuthenticatedUser,
  ) {
    return {
      message: 'User retrieved successfully',
      data: await this.usersService.findByIdForRequester(
        id,
        requester.id,
        requester.role,
      ),
    };
  }

  @Patch(':id/block')
  @Roles(UserRole.admin)
  @ApiOperation({ summary: 'Block or unblock a user (admin)' })
  async setBlockedStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BlockUserDto,
    @CurrentUser('id') adminId: string,
  ) {
    return {
      message: dto.isBlocked
        ? 'User blocked successfully'
        : 'User unblocked successfully',
      data: await this.usersService.setBlockedStatus(adminId, id, dto),
    };
  }

  @Patch(':id/role')
  @Roles(UserRole.admin)
  @ApiOperation({ summary: "Change a user's role (admin)" })
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser('id') adminId: string,
  ) {
    return {
      message: 'Role updated successfully',
      data: await this.usersService.updateRole(adminId, id, dto),
    };
  }
}
