import { ConfigService } from '@nestjs/config';
import { NotificacionesService, tutoresDestino } from './notificaciones.service';
import { SmsStubEnviador } from './mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from './mensajeria/whatsapp-cloud';

function prismaMock() {
  return {
    notificacion: {
      create: jest.fn().mockImplementation(async ({ data }: { data: unknown }) => ({
        id: 'n1',
        ...(data as object),
      })),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };
}

function configVacio(): ConfigService {
  return { get: () => '' } as unknown as ConfigService;
}

describe('NotificacionesService', () => {
  it('siempre crea fila INAPP y no llama Graph si faltan env WhatsApp', async () => {
    const prisma = prismaMock();
    const wa = new WhatsAppCloudEnviador(configVacio());
    wa.http = jest.fn() as never;
    const sms = new SmsStubEnviador();
    const svc = new NotificacionesService(prisma as never, wa, sms);

    await svc.crear({
      tenantId: 't1',
      tutorId: 'tu1',
      telefono: '5215550000000',
      tipo: 'ENTRADA',
      titulo: 'Entrada al plantel',
      cuerpo: 'Tu hijo/a Ana registró un acceso a las 07:15.',
    });

    expect(prisma.notificacion.create).toHaveBeenCalledTimes(1);
    expect(prisma.notificacion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          canal: 'INAPP',
          tipo: 'ENTRADA',
          tutorId: 'tu1',
        }),
      }),
    );
    expect(wa.http).not.toHaveBeenCalled();
  });

  it('redacta CURP y photoData antes de persistir', async () => {
    const prisma = prismaMock();
    const wa = new WhatsAppCloudEnviador(configVacio());
    const svc = new NotificacionesService(prisma as never, wa, new SmsStubEnviador());

    await svc.crear({
      tenantId: 't1',
      tutorId: 'tu1',
      tipo: 'ENTRADA',
      titulo: 'x',
      cuerpo: 'CURP GOPA850101HDFRRN09 photoData=AAA',
    });

    const data = prisma.notificacion.create.mock.calls[0][0].data as { cuerpo: string };
    expect(data.cuerpo).not.toMatch(/GOPA850101HDFRRN09/);
    expect(data.cuerpo).not.toMatch(/AAA/);
    expect(data.cuerpo).toContain('[redactado]');
  });

  it('guarda enviadaEn o error en canal WHATSAPP cuando Graph responde', async () => {
    const prisma = prismaMock();
    const wa = new WhatsAppCloudEnviador({
      get: (k: string) =>
        k === 'WHATSAPP_TOKEN' ? 'tok' : k === 'WHATSAPP_PHONE_NUMBER_ID' ? 'pn' : '',
    } as unknown as ConfigService);
    wa.http = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => 'bad',
    }) as never;
    const svc = new NotificacionesService(prisma as never, wa, new SmsStubEnviador());

    await svc.crear({
      tenantId: 't1',
      tutorId: 'tu1',
      telefono: '5215550001111',
      tipo: 'ENTRADA',
      titulo: 'Entrada',
      cuerpo: 'ok',
    });

    expect(prisma.notificacion.create).toHaveBeenCalledTimes(2);
    const waRow = prisma.notificacion.create.mock.calls[1][0].data as {
      canal: string;
      error: string | null;
      enviadaEn: Date | null;
    };
    expect(waRow.canal).toBe('WHATSAPP');
    expect(waRow.enviadaEn).toBeNull();
    expect(waRow.error).toMatch(/HTTP 400/);
  });

  it('elige tutores con puedeConsentir; si no hay, avisa a todos', () => {
    const mix = [
      { puedeConsentir: false, tutor: { id: 'a', telefono: null } },
      { puedeConsentir: true, tutor: { id: 'b', telefono: '1' } },
    ];
    expect(tutoresDestino(mix).map((t) => t.id)).toEqual(['b']);
    const ninguno = [
      { puedeConsentir: false, tutor: { id: 'a', telefono: null } },
      { puedeConsentir: false, tutor: { id: 'c', telefono: null } },
    ];
    expect(tutoresDestino(ninguno).map((t) => t.id)).toEqual(['a', 'c']);
  });
});
