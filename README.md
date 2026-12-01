# Microservices E-commerce Backend (NestJS)

Backend system for an e-commerce platform built with NestJS microservices, gRPC, MongoDB, and an API Gateway.

## Overview

This repository contains:

- `api-gateway`: HTTP entry point for clients
- `auth`: authentication and JWT token service
- `users`: user profile, address, and shop management
- `products`: product catalog and stock management
- `orders`: order creation and status management
- `ratings`: product ratings and rating summary aggregation
- `email`: activation email sending service
- `libs/common`: shared protobuf types, error mapping, Cloudinary module, helpers
- `proto/`: protobuf contracts for all gRPC services

## Architecture

- Client -> `API Gateway` (`/api/*`)
- API Gateway -> gRPC calls to internal services
- Services use MongoDB (via Mongoose) for persistence
- Cross-service business flows:
- Order creation validates user/profile + default address + product stock
- Stock is decreased through product service and rolled back on partial failure
- Rating updates are aggregated and synced back to product rating

### Default ports

- API Gateway: `8080`
- Auth gRPC: `50051`
- Users gRPC: `50052`
- Email gRPC: `50053`
- Products gRPC: `50054`
- Orders gRPC: `50055`
- Ratings gRPC: `50056`

## Tech Stack

- NestJS 11
- TypeScript
- gRPC + Protocol Buffers
- MongoDB + Mongoose
- JWT + Passport
- Class Validator / Class Transformer
- Cloudinary (image upload)
- Nodemailer + Handlebars (email templates)

## Prerequisites

- Node.js (recommended: 20+)
- pnpm
- MongoDB instance
- Cloudinary account (for image upload)
- SMTP account (for activation emails)

## Setup

```bash
pnpm install
```

Create `.env` in project root:

```env
# Database
MONGO_URI=mongodb://localhost:27017/microservices

# JWT
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=3h

# Activation link base URL (used by users service)
CLIENT_APP_URL=http://localhost:3000
API_GATEWAY_URL=http://localhost:8080

# Email SMTP
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=your_email@gmail.com
MAIL_PASSWORD=your_email_password
MAIL_FROM=noreply@example.com

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# gRPC URLs (optional if using defaults)
AUTH_GRPC_URL=0.0.0.0:50051
USERS_GRPC_URL=0.0.0.0:50052
EMAIL_GRPC_URL=0.0.0.0:50053
PRODUCTS_GRPC_URL=0.0.0.0:50054
ORDERS_GRPC_URL=0.0.0.0:50055
RATINGS_GRPC_URL=0.0.0.0:50056

# Proto paths (optional; defaults to proto/*.proto)
AUTH_PROTO_PATH=proto/auth.proto
USERS_PROTO_PATH=proto/users.proto
EMAIL_PROTO_PATH=proto/email.proto
PRODUCTS_PROTO_PATH=proto/products.proto
ORDERS_PROTO_PATH=proto/orders.proto
RATINGS_PROTO_PATH=proto/ratings.proto
```

## Run Services (Development)

Run each service in a separate terminal:

```bash
pnpm run start:dev:api
pnpm run start:auth:dev
pnpm run start:users:dev
pnpm run start:email:dev
pnpm run start:products:dev
pnpm run start:orders:dev
pnpm run start:ratings:dev
```

Note: current `pnpm run dev` script includes `carts`, but there is no `apps/carts` service in this repository.

## API Gateway Base URL

```text
http://localhost:8080/api
```

## Main HTTP Endpoints

### Auth

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/activate?code=...`

### Users

- `GET /api/users/profile/my-profile`
- `PUT /api/users/profile`
- `POST /api/users/addresses`
- `GET /api/users/addresses`
- `PUT /api/users/addresses/:id`
- `DELETE /api/users/addresses/:id`
- `POST /api/users/shops`
- `GET /api/users/shops/my-shop`
- `GET /api/users/shops`

### Products

- `POST /api/products` (supports multipart upload for thumbnail/images)
- `GET /api/products`
- `GET /api/products/:id`
- `PUT /api/products/:id`
- `DELETE /api/products/:id`

### Orders

- `POST /api/orders`
- `GET /api/orders/my-orders`
- `GET /api/orders/shop`
- `GET /api/orders/:id`
- `PUT /api/orders/:id/status`

### Ratings

- `POST /api/ratings` (supports multipart image upload)
- `GET /api/ratings/product/:productId/summary`
- `GET /api/ratings/product/:productId`

### Upload

- `POST /api/upload/images` (JPEG/PNG/JPG/WEBP, max 10 files)

## Testing and Quality

```bash
pnpm run lint
pnpm run test
pnpm run test:cov
```

## Project Structure

```text
apps/
  api-gateway/
  auth/
  users/
  email/
  products/
  orders/
  ratings/
libs/
  common/
proto/
```

## Notes

- API Gateway applies global validation and standardized response/error formatting.
- gRPC error codes are mapped to HTTP errors in gateway services.
- Auth flow uses bcrypt + JWT and account activation via email link/code.

