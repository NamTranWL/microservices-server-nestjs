import { Injectable, UnauthorizedException, ConflictException, NotFoundException } from '@nestjs/common';
import type { 
  User, 
  CreateUserRequest, 
  LoginRequest, 
  AuthResponse, 
  UserRole,
  UserDto 
} from '@it4409/common';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class UsersService {
  private users: User[] = [];

  constructor() {
    // Seed some test data
    this.users = [
      {
        id: '1',
        email: 'admin@example.com',
        password: '$2b$10$example', // hashed password for 'admin123'
        name: 'Admin User',
        phone: '1234567890',
        address: '123 Admin Street',
        role: 'admin' as UserRole,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: '2',
        email: 'user@example.com',
        password: '$2b$10$example', // hashed password for 'user123'
        name: 'Regular User',
        phone: '0987654321',
        address: '456 User Avenue',
        role: 'user' as UserRole,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
  }

  async createUser(userData: CreateUserRequest): Promise<User> {
    // Check if user already exists
    const existingUser = this.users.find(user => user.email === userData.email);
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(userData.password, 10);

    const newUser: User = {
      id: uuidv4(),
      email: userData.email,
      password: hashedPassword,
      name: userData.name,
      phone: userData.phone,
      address: userData.address,
      role: 'user' as UserRole,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.users.push(newUser);
    return newUser;
  }

  async login(loginData: LoginRequest): Promise<AuthResponse> {
    const user = this.users.find(u => u.email === loginData.email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(loginData.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // In a real app, you would generate a JWT token here
    const { password, ...userWithoutPassword } = user;
    
    return {
      access_token: 'fake-jwt-token', // Replace with real JWT
      user: userWithoutPassword,
    };
  }

  async findById(id: string): Promise<User | null> {
    return this.users.find(user => user.id === id) || null;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find(user => user.email === email) || null;
  }

  async updateProfile(id: string, updates: Partial<User>): Promise<User> {
    const userIndex = this.users.findIndex(user => user.id === id);
    if (userIndex === -1) {
      throw new NotFoundException('User not found');
    }

    this.users[userIndex] = {
      ...this.users[userIndex],
      ...updates,
      id, // Ensure ID cannot be changed
      updatedAt: new Date(),
    };

    return this.users[userIndex];
  }

  // Legacy method for backward compatibility
  findByIdLegacy(id: string): UserDto {
    const user = this.findById(id);
    return { id, name: user ? (user as any).name : `User #${id}` };
  }
}
