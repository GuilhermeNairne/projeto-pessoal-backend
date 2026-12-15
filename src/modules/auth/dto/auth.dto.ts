import { IsEmail, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PasswordPolicy } from '../decorators/password-policy.decorator';

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @PasswordPolicy()
  @IsNotEmpty()
  password!: string;

  @IsOptional()
  @IsString()
  profile_picture?: string;
}
