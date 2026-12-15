import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';
import { ResetPasswordDto } from './reset-password.dto';

async function newPasswordErrors(
  dtoClass: typeof ChangePasswordDto | typeof ResetPasswordDto,
  newPassword: unknown,
) {
  const dto = plainToInstance(dtoClass, {
    currentPassword: 'senha-atual',
    newPassword,
  });
  const errors = await validate(dto);
  const error = errors.find((e) => e.property === 'newPassword');
  return Object.values(error?.constraints ?? {});
}

describe.each([
  ['ChangePasswordDto', ChangePasswordDto],
  ['ResetPasswordDto', ResetPasswordDto],
])('%s - política de senha', (_name, dtoClass) => {
  it('aceita senha válida', async () => {
    expect(await newPasswordErrors(dtoClass, 'Nova@Senha1')).toEqual([]);
  });

  it.each([
    ['curta', 'Ab1!xyz', 'A senha deve ter no mínimo 8 caracteres'],
    ['sem letras', '12345678!', 'A senha deve conter ao menos uma letra'],
    ['sem números', 'SenhaForte!', 'A senha deve conter ao menos um número'],
    [
      'sem caractere especial',
      'Senha1234',
      'A senha deve conter ao menos um caractere especial',
    ],
  ])('rejeita senha %s', async (_caso, password, message) => {
    expect(await newPasswordErrors(dtoClass, password)).toContain(message);
  });

  it('rejeita senha ausente', async () => {
    expect(
      (await newPasswordErrors(dtoClass, undefined)).length,
    ).toBeGreaterThan(0);
  });
});
