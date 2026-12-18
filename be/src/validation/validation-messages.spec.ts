import { BadRequestException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { SystemRecordController } from '../system-record/system-record.controller';
import { SystemRecordService } from '../system-record/system-record.service';
import { validationMessage, validationMessages } from './validation-messages';

describe('Vietnamese validation messages', () => {
  it('maps common class-validator messages and preserves allowed values', () => {
    expect(validationMessage('instagram must be a string')).toBe('instagram phải là chuỗi');
    expect(validationMessage('records must be an array')).toBe('records phải là mảng');
    expect(validationMessage('body should not be empty')).toBe('body không được để trống');
    expect(validationMessage('email must be an email')).toBe('email phải là email hợp lệ');
    expect(validationMessage('channel must be one of the following values: instagram, whatsapp')).toBe('channel phải là một trong các giá trị: instagram, whatsapp');
    expect(validationMessage('password must be longer than or equal to 8 characters')).toBe('password phải có ít nhất 8 ký tự');
  });

  it('returns localized validation errors from a bot endpoint with the standard 400 response shape', async () => {
    const module = await Test.createTestingModule({
      controllers: [SystemRecordController],
      providers: [{ provide: SystemRecordService, useValue: { createNote: jest.fn() } }],
    }).compile();
    const app: INestApplication = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) => new BadRequestException(validationMessages(errors)),
    }));
    await app.init();
    try {
      const response = await request(app.getHttpServer()).post('/api/system-notes').send({ body: 123 });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ statusCode: 400, message: ['body không được dài quá 4000 ký tự', 'body phải là chuỗi'], error: 'Bad Request' });
    } finally {
      await app.close();
    }
  });
});
