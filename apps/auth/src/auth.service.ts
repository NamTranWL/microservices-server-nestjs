import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { UsersService } from './users/user.service';
import { UserDocument } from './users/schemas/user.schema';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async register(name: string, email: string, password: string) {
    const user = await this.usersService.create(name, email, password);
    return this.buildAuthResult(user);
  }

  async login(email: string, password: string) {
    const user = await this.usersService.validate(email, password);
    return this.buildAuthResult(user);
  }

  async me(userId: string) {
    const user = await this.usersService.findById(userId);
    return this.mapUser(user);
  }

  private buildAuthResult(user: UserDocument) {
    const payload = { sub: user.id, email: user.email, roles: user.roles };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: this.mapUser(user),
    };
  }

  private mapUser(user: UserDocument) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roles: user.roles,
    };
  }
}
