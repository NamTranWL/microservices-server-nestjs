import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';

import {
  SendActivationEmailRequest,
  SendActivationEmailResponse,
} from './grpc/interfaces/email';

@Injectable()
export class EmailService {
  constructor(private readonly mailerService: MailerService) {}

  async sendActivationEmail(
    data: SendActivationEmailRequest,
  ): Promise<SendActivationEmailResponse> {
    await this.mailerService.sendMail({
      to: data.email,
      subject:
        'Chào mừng đến với TutorMatch! Vui lòng kích hoạt tài khoản của bạn',
      template: 'register',
      context: {
        name: data.name,
        activationCode: data.activationCode,
        activationLink: data.activationLink,
      },
    });

    return { success: true };
  }
}
