import { Observable } from 'rxjs';

export interface SendActivationEmailRequest {
  email: string;
  name: string;
  activationCode: string;
  activationLink: string;
}

export interface SendActivationEmailResponse {
  success: boolean;
}

export interface EmailServiceClient {
  sendActivationEmail(
    data: SendActivationEmailRequest,
  ): Observable<SendActivationEmailResponse>;
}
