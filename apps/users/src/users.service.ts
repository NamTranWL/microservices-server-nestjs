import { Injectable } from '@nestjs/common';
import { UserDto } from '@it4409/common';

@Injectable()
export class UsersService {
  findById(id: string): UserDto {
    return { id, name: `User #${id}` };
  }
}
