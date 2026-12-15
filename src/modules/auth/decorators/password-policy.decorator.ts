import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt ignora tudo além de 72 bytes
export const PASSWORD_MAX_LENGTH = 72;

export function PasswordPolicy() {
  return applyDecorators(
    IsString({ message: 'A senha deve ser um texto' }),
    MinLength(PASSWORD_MIN_LENGTH, {
      message: `A senha deve ter no mínimo ${PASSWORD_MIN_LENGTH} caracteres`,
    }),
    MaxLength(PASSWORD_MAX_LENGTH, {
      message: `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres`,
    }),
    Matches(/\p{L}/u, { message: 'A senha deve conter ao menos uma letra' }),
    Matches(/\p{N}/u, { message: 'A senha deve conter ao menos um número' }),
    Matches(/[^\p{L}\p{N}\s]/u, {
      message: 'A senha deve conter ao menos um caractere especial',
    }),
  );
}
