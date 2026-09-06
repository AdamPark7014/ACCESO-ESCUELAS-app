import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HctExceptionFilter } from './common/filters/hct-exception.filter';
import { AccesoDenegadoFilter } from './auditoria/acceso-denegado.filter';
import { BitacoraService } from './auditoria/bitacora.service';

async function bootstrap() {
  // rawBody: webhooks Stripe necesitan el cuerpo crudo para Stripe-Signature.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const logger = new Logger('acceso-escuelas');

  app.setGlobalPrefix('api');
  // En producción hace falta CORS_ORIGENES (lista separada por comas) o
  // PUBLIC_WEB_URL. Reflejar cualquier Origin con credentials=true era una
  // puerta abierta a cualquier sitio que robara un JWT.
  const origenes = [
    ...(process.env.CORS_ORIGENES ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    ...(process.env.PUBLIC_WEB_URL ? [process.env.PUBLIC_WEB_URL.replace(/\/$/, '')] : []),
  ];
  const unicos = [...new Set(origenes)];
  const enProd = process.env.NODE_ENV === 'production';
  if (enProd && unicos.length === 0) {
    logger.warn(
      'CORS: producción sin CORS_ORIGENES ni PUBLIC_WEB_URL — el navegador no podrá hablar con la API. Configúralos.',
    );
  }
  app.enableCors({
    origin: unicos.length > 0 ? unicos : enProd ? false : true,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );
  app.useGlobalFilters(
    new HctExceptionFilter(),
    new AccesoDenegadoFilter(app.get(BitacoraService)),
  );

  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('acceso-escuelas')
      .setDescription('Accesos, visitantes y video sobre Hik-Connect for Teams')
      .setVersion('1.0')
      .addTag(
        'escuela',
        'Plantel: alumnos, consentimiento, asistencia, enrolamiento y cobranza',
      )
      .addTag('familia', 'Portal del tutor: hijos, consentimientos y avisos')
      .addTag(
        'privacidad',
        'Derechos ARCO. Recibir no es conceder. No afirma cumplimiento LFPDPPP',
      )
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'jwt')
      .build(),
  );
  // Mapa de ataque en prod: solo si SWAGGER_PUBLICO=1 (ops / red interna).
  if (!enProd || process.env.SWAGGER_PUBLICO === '1') {
    SwaggerModule.setup('api/docs', app, doc);
  }

  const puerto = Number(process.env.API_PORT ?? 3001);
  await app.listen(puerto);
  logger.log(`API en http://localhost:${puerto}/api`);
  if (!enProd || process.env.SWAGGER_PUBLICO === '1') {
    logger.log(`Swagger en http://localhost:${puerto}/api/docs`);
  }
}

bootstrap();
