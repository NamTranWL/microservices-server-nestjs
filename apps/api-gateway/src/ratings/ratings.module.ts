import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'path';
import { RatingsController } from './ratings.controller';
import { RatingsService } from './ratings.service';
import { CloudinaryModule } from '@app/common';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'RATINGS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: config.get<string>('RATINGS_GRPC_URL') || '0.0.0.0:50056',
            package: 'ratings',
            loader: GRPC_LOADER_OPTIONS,
            protoPath:
              config.get<string>('RATINGS_PROTO_PATH') ||
              join(process.cwd(), 'proto', 'ratings.proto'),
          },
        }),
      },
    ]),
    CloudinaryModule,
  ],
  controllers: [RatingsController],
  providers: [RatingsService],
})
export class RatingsHttpModule {}
