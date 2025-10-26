import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type { GetUserByIdPayload, UserDto } from '@it4409/common';
import { PATTERN_GET_USER } from '@it4409/common';

import { UsersService } from './users.service';

@Controller()
export class UsersController {
  constructor(private readonly svc: UsersService) {}

  @MessagePattern(PATTERN_GET_USER)
  handleGetUser(@Payload() data: GetUserByIdPayload): UserDto {
    return this.svc.findById(data.id);
  }
}
