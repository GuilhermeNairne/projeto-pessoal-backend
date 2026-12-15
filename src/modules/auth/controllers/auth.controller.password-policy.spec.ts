import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Server } from 'http';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from '../services/auth.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RecoveryPasswordUseCase } from '../useCases/recoveryPassword.useCase';

// Testes HTTP: passam pelo ValidationPipe com a mesma configuração do main.ts
describe('AuthController - política de senha (HTTP)', () => {
  let app: INestApplication;
  const authService = {
    register: jest.fn().mockResolvedValue({ id: 'user-1' }),
    changePassword: jest
      .fn()
      .mockResolvedValue({ message: 'Senha alterada com sucesso' }),
    resetPassword: jest
      .fn()
      .mockResolvedValue({ message: 'Senha atualizada com sucesso' }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: RecoveryPasswordUseCase, useValue: { execute: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest<{ user: unknown }>().user = {
            id: 'user-1',
          };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  const server = () => app.getHttpServer() as Server;

  afterEach(() => jest.clearAllMocks());

  afterAll(async () => {
    await app.close();
  });

  const invalidPasswords: Array<[string, string, string]> = [
    ['curta', 'Ab1!xyz', 'A senha deve ter no mínimo 8 caracteres'],
    ['sem letras', '12345678!', 'A senha deve conter ao menos uma letra'],
    ['sem números', 'SenhaForte!', 'A senha deve conter ao menos um número'],
    [
      'sem caractere especial',
      'Senha1234',
      'A senha deve conter ao menos um caractere especial',
    ],
    [
      'longa demais',
      'a1!' + 'x'.repeat(70),
      'A senha deve ter no máximo 72 caracteres',
    ],
  ];

  describe('POST /auth/register', () => {
    const base = { name: 'Teste', email: 'teste@exemplo.com' };

    it('aceita senha válida e chama o service', async () => {
      await request(server())
        .post('/auth/register')
        .send({ ...base, password: 'Senha@123' })
        .expect(201);

      expect(authService.register).toHaveBeenCalledWith({
        ...base,
        password: 'Senha@123',
      });
    });

    it.each(invalidPasswords)(
      'recusa senha %s com 400',
      async (_caso, password, message) => {
        const res = await request(server())
          .post('/auth/register')
          .send({ ...base, password })
          .expect(400);

        expect((res.body as { message: string[] }).message).toContain(message);
        expect(authService.register).not.toHaveBeenCalled();
      },
    );
  });

  describe('POST /auth/change-password', () => {
    it('aceita senha válida e chama o service', async () => {
      await request(server())
        .post('/auth/change-password')
        .send({ currentPassword: 'antiga', newPassword: 'Nova@Senha1' })
        .expect(201);

      expect(authService.changePassword).toHaveBeenCalledWith(
        'user-1',
        'antiga',
        'Nova@Senha1',
      );
    });

    it.each(invalidPasswords)(
      'recusa senha %s com 400',
      async (_caso, newPassword, message) => {
        const res = await request(server())
          .post('/auth/change-password')
          .send({ currentPassword: 'antiga', newPassword })
          .expect(400);

        expect((res.body as { message: string[] }).message).toContain(message);
        expect(authService.changePassword).not.toHaveBeenCalled();
      },
    );
  });

  describe('POST /auth/reset-password', () => {
    it('aceita senha válida e repassa o token do cookie', async () => {
      await request(server())
        .post('/auth/reset-password')
        .set('Cookie', 'resetPasswordToken=token-123')
        .send({ newPassword: 'Nova@Senha1' })
        .expect(201);

      expect(authService.resetPassword).toHaveBeenCalledWith(
        'token-123',
        'Nova@Senha1',
      );
    });

    it.each(invalidPasswords)(
      'recusa senha %s com 400',
      async (_caso, newPassword, message) => {
        const res = await request(server())
          .post('/auth/reset-password')
          .set('Cookie', 'resetPasswordToken=token-123')
          .send({ newPassword })
          .expect(400);

        expect((res.body as { message: string[] }).message).toContain(message);
        expect(authService.resetPassword).not.toHaveBeenCalled();
      },
    );

    it('recusa body sem newPassword', async () => {
      await request(server()).post('/auth/reset-password').send({}).expect(400);

      expect(authService.resetPassword).not.toHaveBeenCalled();
    });

    it('recusa campos extras (forbidNonWhitelisted)', async () => {
      const res = await request(server())
        .post('/auth/reset-password')
        .send({ newPassword: 'Nova@Senha1', confirmPassword: 'Nova@Senha1' })
        .expect(400);

      expect((res.body as { message: string[] }).message).toContain(
        'property confirmPassword should not exist',
      );
    });
  });
});
