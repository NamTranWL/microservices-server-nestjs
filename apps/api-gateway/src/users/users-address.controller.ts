import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Request,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Auth } from '../auth/auth.decorator';
import { UsersService } from './users.service';
import { CreateAddressDto, UpdateAddressDto } from './users.dto';
import {
  CreateAddressRequest,
  UpdateAddressRequest,
  GetAddressByIdRequest,
  GetAddressesByUserIdRequest,
  DeleteAddressRequest,
  Address,
  GetAddressesByUserIdResponse,
} from '@app/common/types/user.pb';

@Controller('users/addresses')
export class UsersAddressController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Auth()
  async createAddress(
    @Body() body: CreateAddressDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<Address> {
    const userId = req.user.id;
    const createData: CreateAddressRequest = {
      ...body,
      userId,
    };
    return this.usersService.createAddress(createData);
  }

  @Get()
  @Auth()
  async getMyAddresses(
    @Request() req: AuthenticatedRequest,
  ): Promise<GetAddressesByUserIdResponse> {
    const userId = req.user.id;
    const request: GetAddressesByUserIdRequest = { userId };
    return this.usersService.getAddressesByUserId(request);
  }

  @Get(':id')
  @Auth()
  async getAddressById(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<Address> {
    const userId = req.user.id;
    const request: GetAddressByIdRequest = { id, userId };
    return this.usersService.getAddressById(request);
  }

  @Put(':id')
  @Auth()
  async updateAddress(
    @Param('id') id: string,
    @Body() body: UpdateAddressDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<Address> {
    const userId = req.user.id;
    const updateData: UpdateAddressRequest = {
      id,
      ...body,
      userId,
    };
    return this.usersService.updateAddress(updateData);
  }

  @Delete(':id')
  @Auth()
  async deleteAddress(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<{ success: boolean; message: string }> {
    const userId = req.user.id;
    const request: DeleteAddressRequest = { id, userId };
    return this.usersService.deleteAddress(request);
  }
}
