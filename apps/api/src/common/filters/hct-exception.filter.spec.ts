import { ArgumentsHost } from '@nestjs/common';
import { HctError, HctSinCredenciales } from '@hik/client';
import { HctExceptionFilter } from './hct-exception.filter';

function hostConRespuesta() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const res = { status };
  const host = {
    switchToHttp: () => ({ getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('HctExceptionFilter', () => {
  const filtro = new HctExceptionFilter();

  it('traduce HctSinCredenciales a 503 con causa sin-credenciales', () => {
    const { host, status, json } = hostConRespuesta();
    filtro.catch(new HctSinCredenciales(), host);

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ causa: 'sin-credenciales' }),
    );
  });

  it('traduce HctError a 502 con errorCode y subsistema', () => {
    const { host, status, json } = hostConRespuesta();
    filtro.catch(
      new HctError('OPEN123', 'gateway OpenAPI', '/foo', 'cuota agotada'),
      host,
    );

    expect(status).toHaveBeenCalledWith(502);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'OPEN123',
        subsistema: 'gateway OpenAPI',
      }),
    );
  });

  it('502 de VMS no se disfraza de 500 ni de 503', () => {
    const { host, status, json } = hostConRespuesta();
    filtro.catch(
      new HctError('VMS042', 'plataforma VMS', '/area/list', 'timeout'),
      host,
    );

    expect(status).toHaveBeenCalledWith(502);
    expect(status).not.toHaveBeenCalledWith(500);
    expect(status).not.toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'VMS042' }),
    );
  });
});
