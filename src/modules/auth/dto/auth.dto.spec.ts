import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './auth.dto';

async function passwordErrors(password: unknown) {
  const dto = plainToInstance(RegisterDto, {
    name: 'Teste',
    email: 'teste@exemplo.com',
    password,
  });
  const errors = await validate(dto);
  const passwordError = errors.find((e) => e.property === 'password');
  return Object.values(passwordError?.constraints ?? {});
}

describe('RegisterDto - política de senha', () => {
  it.each(['Senha@123', 'abc123!@', 'ção4567#', 'a1!aaaaa'])(
    'aceita senha válida: %s',
    async (password) => {
      expect(await passwordErrors(password)).toEqual([]);
    },
  );

  it('rejeita senha com menos de 8 caracteres', async () => {
    expect(await passwordErrors('Ab1!xyz')).toContain(
      'A senha deve ter no mínimo 8 caracteres',
    );
  });

  it('rejeita senha com mais de 72 caracteres', async () => {
    expect(await passwordErrors('a1!' + 'x'.repeat(70))).toContain(
      'A senha deve ter no máximo 72 caracteres',
    );
  });

  it('rejeita senha sem letras', async () => {
    expect(await passwordErrors('12345678!')).toContain(
      'A senha deve conter ao menos uma letra',
    );
  });

  it('rejeita senha sem números', async () => {
    expect(await passwordErrors('SenhaForte!')).toContain(
      'A senha deve conter ao menos um número',
    );
  });

  it('rejeita senha sem caractere especial', async () => {
    expect(await passwordErrors('Senha1234')).toContain(
      'A senha deve conter ao menos um caractere especial',
    );
  });

  it('não considera espaço como caractere especial', async () => {
    expect(await passwordErrors('Senha 1234')).toContain(
      'A senha deve conter ao menos um caractere especial',
    );
  });

  it('rejeita senha ausente', async () => {
    expect((await passwordErrors(undefined)).length).toBeGreaterThan(0);
  });
});
