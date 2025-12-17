export enum UserRole {
  ADMIN = 'admin',
  SHOP_MANAGER = 'shop_manager',
  USER = 'user',
}

// export enum UserRoleGrpc {
//   USER_ROLE_UNSPECIFIED = 0,
//   USER = 1,
//   ADMIN = 2,
//   SHOP_MANAGER = 3,
// }

export function roleStringToEnum(role: string): UserRole {
  switch (role) {
    case "admin": return UserRole.ADMIN;
    case "shop_manager": return UserRole.SHOP_MANAGER;
    case "user": return UserRole.USER;
    default: return UserRole.USER;
  }
}

export function roleEnumToString(role: UserRole): string {
  switch (role) {
    case UserRole.ADMIN: return "admin";
    case UserRole.SHOP_MANAGER: return "shop_manager";
    case UserRole.USER: return UserRole.USER;
    default: return UserRole.USER as string;
  }
}
