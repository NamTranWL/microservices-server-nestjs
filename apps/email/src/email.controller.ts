import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { EmailService } from './email.service';
import type {
  SendActivationEmailRequest,
  SendActivationEmailResponse,
} from './grpc/interfaces/email';

@Controller()
export class EmailController {
  constructor(private readonly emailService: EmailService) {}

  @GrpcMethod('EmailService', 'SendActivationEmail')
  sendActivationEmail(
    data: SendActivationEmailRequest,
  ): Promise<SendActivationEmailResponse> {
    return this.emailService.sendActivationEmail(data);
  }
}
