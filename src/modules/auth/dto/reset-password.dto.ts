import { PasswordPolicy } from '../decorators/password-policy.decorator';

export class ResetPasswordDto {
  @PasswordPolicy()
  newPassword!: string;
}
