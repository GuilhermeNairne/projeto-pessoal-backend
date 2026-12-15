import { IsNotEmpty, IsString } from 'class-validator';
import { PasswordPolicy } from '../decorators/password-policy.decorator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @PasswordPolicy()
  newPassword!: string;
}
